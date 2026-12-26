import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { SalesService } from './sales/sales.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly amqpConnection: AmqpConnection,
    private readonly service: SalesService,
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
