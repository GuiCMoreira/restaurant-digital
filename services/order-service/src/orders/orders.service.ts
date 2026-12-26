import {
  BadRequestException,
  Injectable,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'crypto';
import { menu } from '@restaurant/shared-types';
import { CreateOrderDto } from './dto/create-order.dto';

export interface OrderItemRecord {
  id: string;
  name: string;
  quantity: number;
  price: number;
}

export interface OrderRecord {
  id: string;
  table_number: number;
  items: OrderItemRecord[];
  total_amount: number;
  status: string;
  created_at: string;
  updated_at: string;
}

const DEMO_RETENTION_MS = 24 * 60 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

const menuItems = new Map(
  menu.flatMap((category) => category.items).map((item) => [item.id, item]),
);

// Tabela em database/schema.sql
@Injectable()
export class OrdersService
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
    const { error } = await this.supabase.from('orders').select('id').limit(1);
    return !error;
  }

  private async deleteOlderThan(ageMs: number): Promise<void> {
    const { error } = await this.supabase
      .from('orders')
      .delete()
      .lt('created_at', new Date(Date.now() - ageMs).toISOString());

    if (error) {
      throw new Error(`Failed to clean up orders: ${error.message}`);
    }
  }

  async createOrder(dto: CreateOrderDto): Promise<OrderRecord> {
    const orderId = randomUUID();
    // Nome e preço vêm do cardápio do servidor, nunca do navegador.
    const items = dto.items.map(({ id, quantity }) => {
      const menuItem = menuItems.get(id);
      if (!menuItem) {
        throw new BadRequestException(`Item fora do cardápio: ${id}`);
      }
      return { id, name: menuItem.name, price: menuItem.price, quantity };
    });
    const totalAmount = items.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    );

    const { data, error } = await this.supabase
      .from('orders')
      .insert({
        id: orderId,
        table_number: dto.tableNumber,
        items,
        total_amount: totalAmount,
        status: 'pending',
      })
      .select()
      .single();

    if (error) {
      throw new Error(`Failed to create order: ${error.message}`);
    }

    return data as OrderRecord;
  }

  async findActiveByTable(tableNumber: number): Promise<OrderRecord[]> {
    const { data, error } = await this.supabase
      .from('orders')
      .select('*')
      .eq('table_number', tableNumber)
      .neq('status', 'closed');

    if (error) {
      throw new Error(
        `Failed to fetch orders for table ${tableNumber}: ${error.message}`,
      );
    }

    return data as OrderRecord[];
  }

  async updateStatus(
    orderId: string,
    status: 'preparing' | 'ready',
  ): Promise<void> {
    // Um evento atrasado não reabre pedido encerrado nem desfaz um "ready".
    const { error } = await this.supabase
      .from('orders')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', orderId)
      .in('status', status === 'preparing' ? ['pending'] : ['pending', 'preparing']);

    if (error) {
      throw new Error(`Failed to update order ${orderId}: ${error.message}`);
    }
  }

  async closeOrdersByIds(orderIds: string[]): Promise<void> {
    if (orderIds.length === 0) return;

    const { error } = await this.supabase
      .from('orders')
      .update({ status: 'closed', updated_at: new Date().toISOString() })
      .in('id', orderIds);

    if (error) {
      throw new Error(`Failed to close orders: ${error.message}`);
    }
  }
}
