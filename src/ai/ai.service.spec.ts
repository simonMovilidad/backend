import { Test, TestingModule } from '@nestjs/testing';
import { AiService } from './ai.service';
import { PrismaService } from '../../config/prisma/prisma.service';

describe('AiService', () => {
  let service: AiService;
  const originalApiKey = process.env.OPENAI_API_KEY;

  const mockPrisma = {
    vehicle: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
    alert: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    delete process.env.OPENAI_API_KEY;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<AiService>(AiService);
  });

  afterAll(() => {
    if (originalApiKey) {
      process.env.OPENAI_API_KEY = originalApiKey;
    } else {
      delete process.env.OPENAI_API_KEY;
    }
  });

  describe('queryIdleVehicles', () => {
    it('should detect vehicles idle longer than threshold', async () => {
      const oldTimestamp = new Date(Date.now() - 30 * 60 * 1000);
      mockPrisma.vehicle.findMany.mockResolvedValue([
        {
          licensePlate: 'ABC-123',
          driverName: 'Juan',
          telemetry: [{ timestamp: oldTimestamp }],
        },
      ]);

      const result = await service.query(
        '¿Qué vehículos llevan detenidos más de 20 minutos?',
      );

      expect(result.answer).toContain('1 vehículo');
      expect(result.answer).toContain('ABC-123');
      expect(result.data).toHaveLength(1);
    });

    it('should report no idle vehicles when none exceed threshold', async () => {
      mockPrisma.vehicle.findMany.mockResolvedValue([
        {
          licensePlate: 'ABC-123',
          driverName: 'Juan',
          telemetry: [{ timestamp: new Date() }],
        },
      ]);

      const result = await service.query(
        'vehículos detenidos más de 20 min',
      );

      expect(result.answer).toContain('No hay vehículos detenidos');
    });
  });

  describe('queryOverspeedVehicles', () => {
    it('should return overspeed alerts', async () => {
      mockPrisma.alert.findMany.mockResolvedValue([
        {
          message: 'Velocidad crítica: 130 km/h',
          vehicle: { licensePlate: 'XYZ-789' },
        },
      ]);

      const result = await service.query('vehículos con exceso de velocidad');

      expect(result.answer).toContain('1 alerta');
      expect(result.answer).toContain('XYZ-789');
    });

    it('should report no overspeed alerts when list is empty', async () => {
      mockPrisma.alert.findMany.mockResolvedValue([]);

      const result = await service.query('exceso de velocidad');

      expect(result.answer).toContain('No hay alertas activas');
    });
  });

  describe('queryLowFuelVehicles', () => {
    it('should return low fuel alerts', async () => {
      mockPrisma.alert.findMany.mockResolvedValue([
        {
          message: 'Combustible bajo: 15%',
          vehicle: { licensePlate: 'FUEL-01' },
        },
      ]);

      const result = await service.query('vehículos con combustible bajo');

      expect(result.answer).toContain('1 vehículo');
      expect(result.answer).toContain('FUEL-01');
    });
  });

  describe('queryFleetSummary', () => {
    it('should return fleet counts', async () => {
      mockPrisma.vehicle.count
        .mockResolvedValueOnce(10)
        .mockResolvedValueOnce(6)
        .mockResolvedValueOnce(4);

      const result = await service.query('dame un resumen de la flota');

      expect(result.answer).toContain('Total de vehículos: 10');
      expect(result.answer).toContain('En movimiento: 6');
      expect(result.answer).toContain('Detenidos: 4');
      expect(result.data).toEqual({ total: 10, moving: 6, idle: 4 });
    });
  });

  describe('queryCriticalVehicles', () => {
    it('should return top critical alerts', async () => {
      mockPrisma.alert.findMany.mockResolvedValue([
        {
          type: 'OVERSPEED',
          message: 'Velocidad crítica',
          vehicle: { licensePlate: 'CRIT-01' },
        },
      ]);
      mockPrisma.alert.count.mockResolvedValue(3);

      const result = await service.query('alertas críticas top 3');

      expect(result.answer).toContain('3 críticas activas');
      expect(result.answer).toContain('CRIT-01');
    });

    it('should report no critical alerts when none exist', async () => {
      mockPrisma.alert.findMany.mockResolvedValue([]);
      mockPrisma.alert.count.mockResolvedValue(0);

      const result = await service.query('vehículos en peligro');

      expect(result.answer).toContain('No hay ningún vehículo en estado crítico');
    });
  });

  describe('queryWithOpenAI fallback', () => {
    it('should return graceful message when OPENAI_API_KEY is not set', async () => {
      const result = await service.query('¿Cuál es el clima hoy?');

      expect(result.answer).toContain('No pude interpretar automáticamente');
      expect(mockPrisma.vehicle.findMany).not.toHaveBeenCalled();
    });
  });
});
