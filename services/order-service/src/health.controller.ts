import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { OrdersService } from './orders/orders.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly amqpConnection: AmqpConnection,
    private readonly service: OrdersService,
  ) {}

  @Get()
  async check() {
    const status = {
      rabbitmq: this.amqpConnection.connected,
      database: await this.service.isDatabaseUp(),
    };

    if (Object.values(status).includes(false)) {
      throw new ServiceUnavailableException(status);
    }
    return status;
  }
}
