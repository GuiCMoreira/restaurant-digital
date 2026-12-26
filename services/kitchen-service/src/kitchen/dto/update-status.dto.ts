import { IsIn } from 'class-validator';

export class UpdateStatusDto {
  @IsIn(['preparing', 'ready'])
  status!: 'preparing' | 'ready';
}
