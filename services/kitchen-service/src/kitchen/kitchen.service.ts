import {
  Injectable,
  NotFoundException,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { KitchenQueuedEvent } from '@restaurant/shared-types';

export interface KitchenOrderRecord {
  orderId: string;
  tableNumber: number;
  items: Array<{ name: string; quantity: number }>;
  status: 'pending' | 'preparing' | 'ready';
  createdAt: string;
  updatedAt: string;
}

interface KitchenOrderRow {
  order_id: string;
  table_number: number;
  items: KitchenOrderRecord['items'];
  status: KitchenOrderRecord['status'];
  created_at: string;
  updated_at: string;
}

const DEMO_RETENTION_MS = 24 * 60 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

const toRecord = (row: KitchenOrderRow): KitchenOrderRecord => ({
  orderId: row.order_id,
  tableNumber: row.table_number,
  items: row.items,
  status: row.status,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

// Tabela em database/schema.sql
@Injectable()
export class KitchenService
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
    const { error } = await this.supabase.from('kitchen_orders').select('order_id').limit(1);
    return !error;
  }

  private async deleteOlderThan(ageMs: number): Promise<void> {
    const { error } = await this.supabase
      .from('kitchen_orders')
      .delete()
      .lt('created_at', new Date(Date.now() - ageMs).toISOString());

    if (error) {
      throw new Error(`Failed to clean up kitchen_orders: ${error.message}`);
    }
  }

  async addToQueue(event: KitchenQueuedEvent): Promise<void> {
    // Mensagem reentregue pela fila não pode devolver o pedido para "pending".
    const { error } = await this.supabase.from('kitchen_orders').upsert(
      {
        order_id: event.orderId,
        table_number: event.tableNumber,
        items: event.items,
      },
      { onConflict: 'order_id', ignoreDuplicates: true },
    );

    if (error) {
      throw new Error(`Failed to queue order ${event.orderId}: ${error.message}`);
    }
  }

  async getQueue(): Promise<KitchenOrderRecord[]> {
    const { data, error } = await this.supabase
      .from('kitchen_orders')
      .select('*')
      .order('created_at');

    if (error) {
      throw new Error(`Failed to fetch kitchen queue: ${error.message}`);
    }

    return (data as KitchenOrderRow[]).map(toRecord);
  }

  async updateStatus(
    orderId: string,
    status: 'preparing' | 'ready',
  ): Promise<{ order: KitchenOrderRecord; changed: boolean }> {
    const { data, error } = await this.supabase
      .from('kitchen_orders')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('order_id', orderId)
      // Só avança: repetir o status, ou voltar, não muda nada nem gera evento.
      .in('status', status === 'preparing' ? ['pending'] : ['pending', 'preparing'])
      .select()
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to update order ${orderId}: ${error.message}`);
    }
    if (data) {
      return { order: toRecord(data as KitchenOrderRow), changed: true };
    }

    const { data: current } = await this.supabase
      .from('kitchen_orders')
      .select('*')
      .eq('order_id', orderId)
      .maybeSingle();
    if (!current) {
      throw new NotFoundException(
        `Order ${orderId} not found in kitchen queue`,
      );
    }

    return { order: toRecord(current as KitchenOrderRow), changed: false };
  }

  async clearFinished(tableNumber?: number): Promise<number> {
    let query = this.supabase
      .from('kitchen_orders')
      .delete()
      .eq('status', 'ready');
    if (tableNumber !== undefined) {
      query = query.eq('table_number', tableNumber);
    }

    const { data, error } = await query.select('order_id');

    if (error) {
      throw new Error(`Failed to clear finished orders: ${error.message}`);
    }

    return data.length;
  }
}
