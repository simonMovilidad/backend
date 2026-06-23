import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  ParseIntPipe,
  DefaultValuePipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { TelemetryService } from './telemetry.service';
import { IngestTelemetryDto } from './dto/ingest-telemetry.dto';

@ApiTags('Telemetry')
@Controller('telemetry')
export class TelemetryController {
  constructor(private readonly telemetryService: TelemetryService) {}

  /**
   * POST /telemetry/ingest
   * Receives GPS/telemetry data from the mobile app.
   * Publishes to Kafka and returns 202 Accepted immediately.
   * The actual DB write happens asynchronously via the Consumer.
   */
  @Post('ingest')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Ingest new telemetry data from mobile app' })
  @ApiResponse({ status: 202, description: 'Accepted for asynchronous processing' })
  async ingest(@Body() dto: IngestTelemetryDto) {
    return this.telemetryService.ingest(dto);
  }

  /**
   * GET /telemetry/vehicles
   * Returns the current status and last known position of all vehicles.
   * Used by the dashboard map.
   */
  @Get('vehicles')
  @ApiOperation({ summary: 'Get current status of all vehicles' })
  async getVehiclesStatus() {
    return this.telemetryService.getVehiclesStatus();
  }

  /**
   * GET /telemetry/vehicles/:id/history
   * Returns the telemetry history for a specific vehicle.
   */
  @Get('vehicles/:id/history')
  @ApiOperation({ summary: 'Get telemetry history for a specific vehicle' })
  async getVehicleHistory(
    @Param('id') id: string,
    @Query('limit', new DefaultValuePipe(100), ParseIntPipe) limit: number,
  ) {
    return this.telemetryService.getVehicleHistory(id, limit);
  }

  /**
   * GET /telemetry/alerts
   * Returns all unresolved alerts. Used by the dashboard alert panel.
   */
  @Get('alerts')
  @ApiOperation({ summary: 'Get active alerts' })
  async getActiveAlerts() {
    return this.telemetryService.getActiveAlerts();
  }
}
