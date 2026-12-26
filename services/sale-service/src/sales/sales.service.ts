import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { OrderConfirmedEvent, OrderItem } from '@restaurant/shared-types';

const DEMO_RETENTION_MS = 24 * 60 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
const READ_ATTEMPTS = 3;
const READ_DELAY_MS = 2000;

export interface SaleRecord {
  id: string;
  table_number: number;
  status: 'open' | 'closed';
  total_amount: number;
  created_at: string;
  closed_at: string | null;
  bill_requested: boolean;
  bill_requested_at: string | null;
}

export interface SaleItemRecord {
  id: string;
  sale_id: string;
  order_id: string;
  items: OrderItem[];
  amount: number;
  kitchen_status: string;
  created_at: string;
}

export interface SaleWithItems extends SaleRecord {
  items: SaleItemRecord[];
}

// Tabelas em database/schema.sql
@Injectable()
export class SalesService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly supabase: SupabaseClient;
  private cleanupTimer?: NodeJS.Timeout;

  constructor(private readonly configService: ConfigService) {
    this.supabase = createClient(
      this.configService.get<string>('SUPABASE_URL') ?? '',
      this.configService.get<string>('SUPABASE_KEY') ?? '',
    );
  }

  /** A demo é pública: o que tem mais de 24 horas é apagado. */
  onApplicationBootstrap(): void {
    const run = () =>
      this.deleteOlderThan(DEMO_RETENTION_MS).catch((error: Error) =>
        console.error('[Limpeza]', error.message),
      );
    void run();
    this.cleanupTimer = setInterval(run, CLEANUP_INTERVAL_MS);
  }

  onApplicationShutdown(): void {
    clearInterval(this.cleanupTimer);
  }

  async isDatabaseUp(): Promise<boolean> {
    const { error } = await this.supabase.from('sales').select('id').limit(1);
    return !error;
  }

  private async deleteOlderThan(ageMs: number): Promise<void> {
    const { error } = await this.supabase
      .from('sales')
      .delete()
      .lt('updated_at', new Date(Date.now() - ageMs).toISOString());

    if (error) {
      throw new Error(`Failed to clean up sales: ${error.message}`);
    }
  }

  async addOrderToSale(event: OrderConfirmedEvent): Promise<SaleRecord> {
    const amount = event.items.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    );

    const { data, error } = await this.supabase.rpc('add_order_to_sale', {
      p_table: event.tableNumber,
      p_order: event.orderId,
      p_items: event.items,
      p_amount: amount,
    });

    if (error) {
      throw new Error(
        `Failed to add order ${event.orderId} to table ${event.tableNumber}: ${error.message}`,
      );
    }

    return data as SaleRecord;
  }

  async getSaleByTable(tableNumber: number): Promise<SaleWithItems | null> {
    const { data: sale, error: findError } = await this.supabase
      .from('sales')
      .select('*')
      .eq('table_number', tableNumber)
      .eq('status', 'open')
      .maybeSingle();

    if (findError) {
      throw new Error(
        `Failed to fetch sale for table ${tableNumber}: ${findError.message}`,
      );
    }

    if (!sale) {
      return null;
    }

    return this.attachItems(sale as SaleRecord);
  }

  async closeSale(tableNumber: number): Promise<SaleWithItems> {
    const { data, error } = await this.supabase.rpc('close_sale', {
      p_table: tableNumber,
    });

    if (error?.message === 'sale_not_found') {
      throw new NotFoundException(`No open sale found for table ${tableNumber}`);
    }
    if (error?.message === 'sale_has_active_orders') {
      throw new BadRequestException(
        'Existem pedidos em aberto na cozinha para esta mesa. Aguarde todos os pedidos serem finalizados.',
      );
    }
    if (error) {
      throw new Error(`Failed to close table ${tableNumber}: ${error.message}`);
    }

    return this.attachItems(data as SaleRecord);
  }

  async requestBill(tableNumber: number): Promise<SaleRecord> {
    const { data: openSale, error: findError } = await this.supabase
      .from('sales')
      .select('*')
      .eq('table_number', tableNumber)
      .eq('status', 'open')
      .maybeSingle();

    if (findError) {
      throw new Error(
        `Failed to find open sale for table ${tableNumber}: ${findError.message}`,
      );
    }

    if (!openSale) {
      throw new NotFoundException(`No open sale found for table ${tableNumber}`);
    }

    const { data: updatedSale, error: updateError } = await this.supabase
      .from('sales')
      .update({
        bill_requested: true,
        bill_requested_at: new Date().toISOString(),
      })
      .eq('id', openSale.id)
      .select()
      .single();

    if (updateError) {
      throw new Error(
        `Failed to request bill for sale ${openSale.id}: ${updateError.message}`,
      );
    }

    return updatedSale as SaleRecord;
  }

  async getAllOpenSales(): Promise<SaleWithItems[]> {
    const { data: sales, error } = await this.supabase
      .from('sales')
      .select('*')
      .eq('status', 'open');

    if (error) {
      throw new Error(`Failed to fetch open sales: ${error.message}`);
    }

    return Promise.all(
      (sales as SaleRecord[]).map((sale) => this.attachItems(sale)),
    );
  }

  /** Cópia local do andamento da cozinha, para fechar a conta sem consultar outro serviço. */
  async updateKitchenStatus(orderId: string, status: string): Promise<void> {
    for (let attempt = 1; attempt <= READ_ATTEMPTS; attempt++) {
      let update = this.supabase
        .from('sale_items')
        .update({ kitchen_status: status })
        .eq('order_id', orderId);
      // Um "preparing" atrasado não pode desfazer um "ready".
      if (status === 'preparing') update = update.eq('kitchen_status', 'pending');

      const { error } = await update;
      if (error) {
        throw new Error(
          `Failed to update kitchen status of ${orderId}: ${error.message}`,
        );
      }

      const { data } = await this.supabase
        .from('sale_items')
        .select('id')
        .eq('order_id', orderId);
      if (data?.length) return;

      // Os eventos chegam por filas diferentes: o pedido pode ainda não estar na comanda.
      await new Promise((resolve) => setTimeout(resolve, READ_DELAY_MS));
    }

    throw new Error(`Order ${orderId} is not in any sale yet`);
  }

  private async attachItems(sale: SaleRecord): Promise<SaleWithItems> {
    const { data: items, error } = await this.supabase
      .from('sale_items')
      .select('*')
      .eq('sale_id', sale.id);

    if (error) {
      throw new Error(
        `Failed to fetch items for sale ${sale.id}: ${error.message}`,
      );
    }

    return { ...sale, items: (items ?? []) as SaleItemRecord[] };
  }
}
