import {
  Injectable,
  OnModuleInit,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import CircuitBreaker from 'opossum';
import { PrismaService } from '../../config/prisma/prisma.service';
import { KafkaService } from '../kafka/kafka.service';
import { EventsGateway } from '../../config/webSocket/events/events.gateway';
import { IngestTelemetryDto } from './dto/ingest-telemetry.dto';

/**
 * TelemetryService orchestrates the core domain logic:
 * 1. Publishes raw data to Kafka (fast, non-blocking).
 * 2. Consumes from Kafka and persists to TimescaleDB using a Circuit Breaker
 *    to prevent database saturation from cascading into full service failure.
 * 3. Broadcasts processed events via WebSocket for real-time dashboard updates.
 */
@Injectable()
export class TelemetryService implements OnModuleInit {
  private readonly logger = new Logger(TelemetryService.name);
  private dbCircuitBreaker: CircuitBreaker;

  constructor(
    private readonly prisma: PrismaService,
    private readonly kafka: KafkaService,
    private readonly eventsGateway: EventsGateway,
  ) {
    // Circuit Breaker: if DB writes fail 50% of the time in a 10s window,
    // the circuit opens and we skip writes for 30s to let the DB recover.
    // This is the "Resiliencia" requirement from the assessment.
    this.dbCircuitBreaker = new CircuitBreaker(
      this.persistTelemetry.bind(this),
      {
        timeout: 5000, // Call fails if not resolved in 5s
        errorThresholdPercentage: 50,
        resetTimeout: 30000,
      },
    );

    this.dbCircuitBreaker.on('open', () =>
      this.logger.warn(
        'Circuit Breaker OPEN — skipping DB writes temporarily.',
      ),
    );
    this.dbCircuitBreaker.on('halfOpen', () =>
      this.logger.log('Circuit Breaker HALF-OPEN — testing DB availability.'),
    );
    this.dbCircuitBreaker.on('close', () =>
      this.logger.log('Circuit Breaker CLOSED — DB writes resumed.'),
    );
  }

  async onModuleInit() {
    await this.kafka.subscribeTelemetry(async (payload) => {
      await this.dbCircuitBreaker.fire(payload);
    });
  }

  /**
   * Step 1 (Producer path): Validate → Publish to Kafka → Return immediately.
   * The mobile app gets a 202 Accepted response in milliseconds.
   */
  async ingest(dto: IngestTelemetryDto): Promise<{ status: string }> {
    try {
      await this.kafka.publishTelemetry(dto);
    } catch (kafkaErr) {
      // Graceful degradation: if Kafka is unavailable (e.g. local dev without Docker),
      // process the payload synchronously via the Circuit Breaker instead of dropping it.
      this.logger.warn(
        `Kafka unavailable — processing synchronously as fallback: ${kafkaErr.message}`,
      );
      await this.dbCircuitBreaker.fire(dto);
    }
    return { status: 'accepted' };
  }

  /**
   * Step 2 (Consumer path): Called by the Circuit Breaker after consuming from Kafka.
   * Persists the event in TimescaleDB and broadcasts to connected WebSocket clients.
   */
  private async persistTelemetry(payload: IngestTelemetryDto): Promise<void> {
    // Auto-register vehicle on first telemetry event (Offline-First / mobile-friendly)
    const vehicle = await this.prisma.vehicle.upsert({
      where: { id: payload.vehicleId },
      create: {
        id: payload.vehicleId,
        licensePlate: payload.vehicleId.toUpperCase(),
        driverName: 'Conductor',
        status: payload.speed > 0 ? 'MOVING' : 'IDLE',
      },
      update: {
        status: payload.speed > 0 ? 'MOVING' : 'IDLE',
      },
    });

    const event = await this.prisma.telemetryEvent.create({
      data: {
        vehicleId: payload.vehicleId,
        latitude: payload.latitude,
        longitude: payload.longitude,
        speed: payload.speed,
        engineRpm: payload.engineRpm,
        fuelLevel: payload.fuelLevel,
      },
    });

    // Update vehicle status
    await this.prisma.vehicle.update({
      where: { id: payload.vehicleId },
      data: {
        status: payload.speed > 0 ? 'MOVING' : 'IDLE',
      },
    });

    // Broadcast to all WebSocket clients (Fase 4 — Dashboard Reactivo)
    this.eventsGateway.emitTelemetry({
      ...event,
      driverName: vehicle.driverName,
      licensePlate: vehicle.licensePlate,
    });

    // Detect anomalies and generate alerts
    await this.detectAnomalies(payload, vehicle.id);
  }

  private async detectAnomalies(
    payload: IngestTelemetryDto,
    vehicleId: string,
  ): Promise<void> {
    const alerts: { type: string; severity: string; message: string }[] = [];

    // OVERSPEED: speed > 80 km/h = warning, > 120 km/h = critical
    if (payload.speed > 120) {
      alerts.push({
        type: 'OVERSPEED',
        severity: 'HIGH',
        message: `Velocidad crítica: ${payload.speed.toFixed(0)} km/h (límite: 120 km/h)`,
      });
    } else if (payload.speed > 80) {
      alerts.push({
        type: 'OVERSPEED',
        severity: 'MEDIUM',
        message: `Exceso de velocidad: ${payload.speed.toFixed(0)} km/h (recomendado: 80 km/h)`,
      });
    }

    // LOW_FUEL: < 20% = warning, < 10% = critical
    if (payload.fuelLevel !== undefined) {
      if (payload.fuelLevel < 10) {
        alerts.push({
          type: 'LOW_FUEL',
          severity: 'HIGH',
          message: `Combustible crítico: ${payload.fuelLevel.toFixed(1)}% — recargar inmediatamente`,
        });
      } else if (payload.fuelLevel < 20) {
        alerts.push({
          type: 'LOW_FUEL',
          severity: 'MEDIUM',
          message: `Combustible bajo: ${payload.fuelLevel.toFixed(1)}% — recargar pronto`,
        });
      }
    }

    // HIGH_RPM: engine overrev
    if (payload.engineRpm !== undefined && payload.engineRpm > 4500) {
      alerts.push({
        type: 'HIGH_RPM',
        severity: 'MEDIUM',
        message: `RPM elevadas: ${payload.engineRpm} rpm — posible conducción agresiva`,
      });
    }

    if (alerts.length > 0) {
      const created = await this.prisma.alert.createMany({
        data: alerts.map((a) => ({ ...a, vehicleId })),
      });
      this.logger.warn(
        `Created ${created.count} alert(s) for vehicle ${vehicleId}`,
      );
      this.eventsGateway.emitAlerts(alerts.map((a) => ({ ...a, vehicleId })));
    }
  }

  /** Returns latest position for each vehicle (used by dashboard map) */
  async getVehiclesStatus() {
    const vehicles = await this.prisma.vehicle.findMany({
      include: {
        telemetry: {
          orderBy: { timestamp: 'desc' },
          take: 1,
        },
      },
    });
    return vehicles;
  }

  /** Returns full telemetry history for a specific vehicle */
  async getVehicleHistory(vehicleId: string, limit = 100) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: vehicleId },
    });
    if (!vehicle) throw new NotFoundException(`Vehicle ${vehicleId} not found`);

    return this.prisma.telemetryEvent.findMany({
      where: { vehicleId },
      orderBy: { timestamp: 'desc' },
      take: limit,
    });
  }

  async getActiveAlerts() {
    return this.prisma.alert.findMany({
      where: { resolved: false },
      include: { vehicle: true },
      orderBy: { createdAt: 'desc' },
    });
  }
}
