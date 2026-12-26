import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrdersPublisher } from './orders.publisher';
import { OrdersService } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly ordersPublisher: OrdersPublisher,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() createOrderDto: CreateOrderDto) {
    if (!this.ordersPublisher.isConnected()) {
      throw new ServiceUnavailableException('Fila de mensagens indisponível');
    }

    const order = await this.ordersService.createOrder(createOrderDto);

    await this.ordersPublisher.publishOrderCreated(order);
    await this.ordersPublisher.publishOrderConfirmed(order);

    return order;
  }

  @Get('table/:tableNumber')
  async findByTable(@Param('tableNumber', ParseIntPipe) tableNumber: number) {
    return this.ordersService.findActiveByTable(tableNumber);
  }
}
