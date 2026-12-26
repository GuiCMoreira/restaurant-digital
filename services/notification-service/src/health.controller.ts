import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';

@Controller('health')
export class HealthController {
  constructor(
    private readonly amqpConnection: AmqpConnection,
  ) {}

  @Get()
  async check() {
    const status = {
      rabbitmq: this.amqpConnection.connected,
    };

    if (Object.values(status).includes(false)) {
      throw new ServiceUnavailableException(status);
    }
    return status;
  }
}
