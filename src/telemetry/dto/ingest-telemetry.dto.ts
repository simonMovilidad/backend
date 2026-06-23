import { IsString, IsNumber, IsOptional, Min, Max } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * DTO for incoming telemetry data from the mobile app.
 * All fields are validated at the controller level before publishing to Kafka.
 */
export class IngestTelemetryDto {
  @ApiProperty({ example: 'veh-123', description: 'ID of the vehicle' })
  @IsString()
  vehicleId: string;

  @ApiProperty({ example: 4.6097, description: 'Latitude' })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude: number;

  @ApiProperty({ example: -74.0817, description: 'Longitude' })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude: number;

  @ApiProperty({ example: 65.5, description: 'Speed in km/h' })
  @IsNumber()
  @Min(0)
  speed: number;

  @ApiPropertyOptional({ example: 2500, description: 'Engine RPM' })
  @IsOptional()
  @IsNumber()
  engineRpm?: number;

  @ApiPropertyOptional({ example: 85, description: 'Fuel level percentage' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  fuelLevel?: number;
}
