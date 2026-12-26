import {
  Injectable,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import type {
  OrderConfirmedEvent,
  OrderCreatedEvent,
} from '@restaurant/shared-types';
import { OrderRecord } from './orders.service';

const RESTAURANT_EXCHANGE = 'restaurant';
const ESTIMATED_PREPARATION_TIME_MINUTES = 15;
const HEARTBEAT_INTERVAL_MS = 60 * 60 * 1000;

@Injectable()
export class OrdersPublisher
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private heartbeatTimer?: NodeJS.Timeout;

  constructor(private readonly amqpConnection: AmqpConnection) {}

  /** O plano gratuito do CloudAMQP apaga instâncias sem nenhuma mensagem por dois meses. */
  onApplicationBootstrap(): void {
    this.heartbeatTimer = setInterval(() => {
      if (!this.isConnected()) return;
      this.amqpConnection
        .publish(RESTAURANT_EXCHANGE, 'system.heartbeat', {})
        .catch((error: Error) => console.error('[Fila]', error.message));
    }, HEARTBEAT_INTERVAL_MS);
  }

  onApplicationShutdown(): void {
    clearInterval(this.heartbeatTimer);
  }

  isConnected(): boolean {
    return this.amqpConnection.connected;
  }

  async publishOrderCreated(order: OrderRecord): Promise<void> {
    const event: OrderCreatedEvent = {
      orderId: order.id,
      tableNumber: order.table_number,
      items: order.items,
      totalAmount: order.total_amount,
      createdAt: order.created_at,
    };

    await this.amqpConnection.publish(
      RESTAURANT_EXCHANGE,
      'order.created',
      event,
    );
  }

  async publishOrderConfirmed(order: OrderRecord): Promise<void> {
    const event: OrderConfirmedEvent = {
      orderId: order.id,
      tableNumber: order.table_number,
      items: order.items,
      estimatedTime: ESTIMATED_PREPARATION_TIME_MINUTES,
    };

    await this.amqpConnection.publish(
      RESTAURANT_EXCHANGE,
      'order.confirmed',
      event,
    );
  }
}
