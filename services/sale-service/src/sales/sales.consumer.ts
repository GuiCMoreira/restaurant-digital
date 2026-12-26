import { Injectable } from '@nestjs/common';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import type {
  KitchenStatusUpdatedEvent,
  OrderConfirmedEvent,
} from '@restaurant/shared-types';
import { SalesPublisher } from './sales.publisher';
import { SalesService } from './sales.service';
import { retryOnceHandler } from '../queue-error-handler';

@Injectable()
export class SalesConsumer {
  constructor(
    private readonly salesService: SalesService,
    private readonly salesPublisher: SalesPublisher,
  ) {}

  @RabbitSubscribe({
    exchange: 'restaurant',
    routingKey: 'order.confirmed',
    queue: 'sale.order.confirmed',
    errorHandler: retryOnceHandler,
  })
  async handleOrderConfirmed(event: OrderConfirmedEvent): Promise<void> {
    const sale = await this.salesService.addOrderToSale(event);
    await this.salesPublisher.publishSaleUpdated(sale);
  }

  @RabbitSubscribe({
    exchange: 'restaurant',
    routingKey: 'kitchen.status_updated',
    queue: 'sale.kitchen.status_updated',
    errorHandler: retryOnceHandler,
  })
  async handleKitchenStatusUpdated(
    event: KitchenStatusUpdatedEvent,
  ): Promise<void> {
    await this.salesService.updateKitchenStatus(event.orderId, event.status);
  }
}
