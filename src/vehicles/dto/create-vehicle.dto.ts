import { IsString, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateVehicleDto {
  @ApiProperty({ example: 'ABC-123', description: 'License plate of the vehicle' })
  @IsString()
  licensePlate: string;

  @ApiProperty({ example: 'John Doe', description: 'Name of the driver', required: false })
  @IsOptional()
  @IsString()
  driverName?: string;
}
