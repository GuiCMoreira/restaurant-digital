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
const UNIQUE_VIOLATION = '23505';
const READ_ATTEMPTS = 3;
const READ_DELAY_MS = 1000;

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
      .lt('created_at', new Date(Date.now() - ageMs).toISOString());

    if (error) {
      throw new Error(`Failed to clean up sales: ${error.message}`);
    }
  }

  async getOrCreateSale(tableNumber: number): Promise<SaleRecord> {
    const { data: existingSale, error: findError } = await this.supabase
      .from('sales')
      .select('*')
      .eq('table_number', tableNumber)
      .eq('status', 'open')
      .maybeSingle();

    if (findError) {
      throw new Error(
        `Failed to look up open sale for table ${tableNumber}: ${findError.message}`,
      );
    }

    if (existingSale) {
      return existingSale as SaleRecord;
    }

    const { data: newSale, error: insertError } = await this.supabase
      .from('sales')
      .insert({ table_number: tableNumber, status: 'open', total_amount: 0 })
      .select()
      .single();

    // Outro pedido da mesma mesa abriu a comanda entre a consulta e a inserção.
    if (insertError?.code === UNIQUE_VIOLATION) {
      return this.getOrCreateSale(tableNumber);
    }

    if (insertError) {
      throw new Error(
        `Failed to create sale for table ${tableNumber}: ${insertError.message}`,
      );
    }

    return newSale as SaleRecord;
  }

  async addOrderToSale(event: OrderConfirmedEvent): Promise<SaleRecord> {
    const sale = await this.getOrCreateSale(event.tableNumber);

    const amount = event.items.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    );

    const { error: insertError } = await this.supabase
      .from('sale_items')
      .insert({
        sale_id: sale.id,
        order_id: event.orderId,
        items: event.items,
        amount,
      });

    // Pedido já registrado: a fila reentregou a mensagem.
    if (insertError && insertError.code !== UNIQUE_VIOLATION) {
      throw new Error(
        `Failed to add order ${event.orderId} to sale ${sale.id}: ${insertError.message}`,
      );
    }

    const { items } = await this.attachItems(sale);
    const totalAmount = items.reduce((sum, item) => sum + item.amount, 0);

    const { data: updatedSale, error: updateError } = await this.supabase
      .from('sales')
      .update({ total_amount: totalAmount })
      .eq('id', sale.id)
      .select()
      .single();

    if (updateError) {
      throw new Error(
        `Failed to update total for sale ${sale.id}: ${updateError.message}`,
      );
    }

    return updatedSale as SaleRecord;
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
    const { data: openSale, error: findError } = await this.supabase
      .from('sales')
      .select('*')
      .eq('table_number', tableNumber)
      .eq('status', 'open')
      .maybeSingle();

    if (findError) {
      throw new Error(
        `Failed to look up open sale for table ${tableNumber}: ${findError.message}`,
      );
    }

    if (!openSale) {
      throw new NotFoundException(`No open sale found for table ${tableNumber}`);
    }

    const { data: saleItems, error: itemsError } = await this.supabase
      .from('sale_items')
      .select('*')
      .eq('sale_id', openSale.id);

    if (itemsError) {
      throw new Error(
        `Failed to fetch items for sale ${openSale.id}: ${itemsError.message}`,
      );
    }

    const hasActiveOrders = (saleItems as SaleItemRecord[]).some(
      (item) => item.kitchen_status !== 'ready',
    );
    if (hasActiveOrders) {
      throw new BadRequestException(
        'Existem pedidos em aberto na cozinha para esta mesa. Aguarde todos os pedidos serem finalizados.',
      );
    }

    const { data: closedSale, error: updateError } = await this.supabase
      .from('sales')
      .update({ status: 'closed', closed_at: new Date().toISOString() })
      .eq('id', openSale.id)
      .select()
      .single();

    if (updateError) {
      throw new Error(
        `Failed to close sale ${openSale.id}: ${updateError.message}`,
      );
    }

    return {
      ...(closedSale as SaleRecord),
      items: (saleItems ?? []) as SaleItemRecord[],
    };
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
      const { data, error } = await this.supabase
        .from('sale_items')
        .update({ kitchen_status: status })
        .eq('order_id', orderId)
        .select('id');

      if (error) {
        throw new Error(
          `Failed to update kitchen status of ${orderId}: ${error.message}`,
        );
      }
      if (data.length > 0) return;

      // Os eventos chegam por filas diferentes: o pedido pode ainda não estar na comanda.
      await new Promise((resolve) => setTimeout(resolve, READ_DELAY_MS));
    }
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
