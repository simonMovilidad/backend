import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { TelemetryService } from './telemetry.service';
import { PrismaService } from '../../config/prisma/prisma.service';
import { KafkaService } from '../kafka/kafka.service';
import { EventsGateway } from '../../config/webSocket/events/events.gateway';
import { IngestTelemetryDto } from './dto/ingest-telemetry.dto';

describe('TelemetryService', () => {
  let service: TelemetryService;

  const mockPrisma = {
    vehicle: {
      upsert: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    telemetryEvent: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
    alert: {
      createMany: jest.fn(),
      findMany: jest.fn(),
    },
  };

  const mockKafka = {
    publishTelemetry: jest.fn(),
    subscribeTelemetry: jest.fn(),
  };

  const mockEventsGateway = {
    emitTelemetry: jest.fn(),
    emitAlerts: jest.fn(),
  };

  const baseDto: IngestTelemetryDto = {
    vehicleId: 'veh-123',
    latitude: 4.6097,
    longitude: -74.0817,
    speed: 65,
    engineRpm: 2500,
    fuelLevel: 85,
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TelemetryService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: KafkaService, useValue: mockKafka },
        { provide: EventsGateway, useValue: mockEventsGateway },
      ],
    }).compile();

    service = module.get<TelemetryService>(TelemetryService);
  });

  describe('ingest', () => {
    it('should publish to Kafka and return accepted', async () => {
      mockKafka.publishTelemetry.mockResolvedValue(undefined);

      const result = await service.ingest(baseDto);

      expect(result).toEqual({ status: 'accepted' });
      expect(mockKafka.publishTelemetry).toHaveBeenCalledWith(baseDto);
    });

    it('should fallback to synchronous persist when Kafka is unavailable', async () => {
      mockKafka.publishTelemetry.mockRejectedValue(new Error('Kafka down'));
      mockPrisma.vehicle.upsert.mockResolvedValue({
        id: 'veh-123',
        driverName: 'Conductor',
        licensePlate: 'VEH-123',
      });
      mockPrisma.telemetryEvent.create.mockResolvedValue({
        id: 'evt-1',
        vehicleId: 'veh-123',
        latitude: baseDto.latitude,
        longitude: baseDto.longitude,
        speed: baseDto.speed,
      });
      mockPrisma.vehicle.update.mockResolvedValue({});

      const result = await service.ingest(baseDto);

      expect(result).toEqual({ status: 'accepted' });
      expect(mockPrisma.vehicle.upsert).toHaveBeenCalled();
      expect(mockEventsGateway.emitTelemetry).toHaveBeenCalled();
    });

    it('should create overspeed alert when speed exceeds 120 km/h', async () => {
      mockKafka.publishTelemetry.mockRejectedValue(new Error('Kafka down'));
      mockPrisma.vehicle.upsert.mockResolvedValue({
        id: 'veh-123',
        driverName: 'Conductor',
        licensePlate: 'VEH-123',
      });
      mockPrisma.telemetryEvent.create.mockResolvedValue({ id: 'evt-1' });
      mockPrisma.vehicle.update.mockResolvedValue({});
      mockPrisma.alert.createMany.mockResolvedValue({ count: 1 });

      await service.ingest({ ...baseDto, speed: 130 });

      expect(mockPrisma.alert.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({ type: 'OVERSPEED', severity: 'HIGH' }),
        ]),
      });
      expect(mockEventsGateway.emitAlerts).toHaveBeenCalled();
    });

    it('should create low fuel alert when fuel is below 10%', async () => {
      mockKafka.publishTelemetry.mockRejectedValue(new Error('Kafka down'));
      mockPrisma.vehicle.upsert.mockResolvedValue({
        id: 'veh-123',
        driverName: 'Conductor',
        licensePlate: 'VEH-123',
      });
      mockPrisma.telemetryEvent.create.mockResolvedValue({ id: 'evt-1' });
      mockPrisma.vehicle.update.mockResolvedValue({});
      mockPrisma.alert.createMany.mockResolvedValue({ count: 1 });

      await service.ingest({ ...baseDto, speed: 0, fuelLevel: 5 });

      expect(mockPrisma.alert.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({ type: 'LOW_FUEL', severity: 'HIGH' }),
        ]),
      });
    });
  });

  describe('getVehiclesStatus', () => {
    it('should return vehicles with latest telemetry', async () => {
      const vehicles = [{ id: 'veh-1', telemetry: [{ speed: 50 }] }];
      mockPrisma.vehicle.findMany.mockResolvedValue(vehicles);

      const result = await service.getVehiclesStatus();

      expect(result).toEqual(vehicles);
      expect(mockPrisma.vehicle.findMany).toHaveBeenCalledWith({
        include: {
          telemetry: { orderBy: { timestamp: 'desc' }, take: 1 },
        },
      });
    });
  });

  describe('getVehicleHistory', () => {
    it('should throw NotFoundException when vehicle does not exist', async () => {
      mockPrisma.vehicle.findUnique.mockResolvedValue(null);

      await expect(service.getVehicleHistory('unknown')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should return telemetry history for existing vehicle', async () => {
      mockPrisma.vehicle.findUnique.mockResolvedValue({ id: 'veh-123' });
      const history = [{ id: 'evt-1', speed: 60 }];
      mockPrisma.telemetryEvent.findMany.mockResolvedValue(history);

      const result = await service.getVehicleHistory('veh-123', 50);

      expect(result).toEqual(history);
      expect(mockPrisma.telemetryEvent.findMany).toHaveBeenCalledWith({
        where: { vehicleId: 'veh-123' },
        orderBy: { timestamp: 'desc' },
        take: 50,
      });
    });
  });

  describe('getActiveAlerts', () => {
    it('should return unresolved alerts with vehicle data', async () => {
      const alerts = [{ id: 'alert-1', resolved: false }];
      mockPrisma.alert.findMany.mockResolvedValue(alerts);

      const result = await service.getActiveAlerts();

      expect(result).toEqual(alerts);
      expect(mockPrisma.alert.findMany).toHaveBeenCalledWith({
        where: { resolved: false },
        include: { vehicle: true },
        orderBy: { createdAt: 'desc' },
      });
    });
  });
});
