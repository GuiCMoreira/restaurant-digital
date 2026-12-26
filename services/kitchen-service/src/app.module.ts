import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { RabbitMQModule } from '@golevelup/nestjs-rabbitmq';
import { KitchenModule } from './kitchen/kitchen.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    {
      ...RabbitMQModule.forRoot({
        uri: process.env.RABBITMQ_URL ?? '',
        exchanges: [
          {
            name: 'restaurant',
            type: 'topic',
          },
        ],
        connectionInitOptions: { wait: false },
      }),
      global: true,
    },
    KitchenModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
