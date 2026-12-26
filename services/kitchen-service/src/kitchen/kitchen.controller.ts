import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { UpdateStatusDto } from './dto/update-status.dto';
import { KitchenGateway } from './kitchen.gateway';
import { KitchenPublisher } from './kitchen.publisher';
import { KitchenService } from './kitchen.service';

@Controller('kitchen')
export class KitchenController {
  constructor(
    private readonly kitchenService: KitchenService,
    private readonly kitchenPublisher: KitchenPublisher,
    private readonly kitchenGateway: KitchenGateway,
  ) {}

  @Get('queue')
  async getQueue() {
    return this.kitchenService.getQueue();
  }

  @Patch('orders/:orderId/status')
  async updateStatus(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() { status }: UpdateStatusDto,
  ) {
    const { order, changed } = await this.kitchenService.updateStatus(
      orderId,
      status,
    );
    if (!changed) return order;

    await this.kitchenPublisher.publishStatusUpdated(
      order.orderId,
      order.tableNumber,
      status,
    );
    await this.kitchenGateway.emitQueueUpdate();

    return order;
  }

  @Delete('queue/finished')
  async clearFinished(
    @Query('table', new ParseIntPipe({ optional: true })) table?: number,
  ) {
    const cleared = await this.kitchenService.clearFinished(table);
    await this.kitchenGateway.emitQueueUpdate();

    return { cleared };
  }
}
