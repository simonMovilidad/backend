import { Test, TestingModule } from '@nestjs/testing';
import { TelemetryController } from './telemetry.controller';
import { TelemetryService } from './telemetry.service';

describe('TelemetryController', () => {
  let controller: TelemetryController;

  const mockTelemetryService = {
    ingest: jest.fn(),
    getVehiclesStatus: jest.fn(),
    getVehicleHistory: jest.fn(),
    getActiveAlerts: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [TelemetryController],
      providers: [
        { provide: TelemetryService, useValue: mockTelemetryService },
      ],
    }).compile();

    controller = module.get<TelemetryController>(TelemetryController);
  });

  it('should delegate ingest to service', async () => {
    const dto = { vehicleId: 'veh-1', latitude: 0, longitude: 0, speed: 50 };
    mockTelemetryService.ingest.mockResolvedValue({ status: 'accepted' });

    const result = await controller.ingest(dto);

    expect(result).toEqual({ status: 'accepted' });
    expect(mockTelemetryService.ingest).toHaveBeenCalledWith(dto);
  });

  it('should delegate getVehiclesStatus to service', async () => {
    const vehicles = [{ id: 'veh-1' }];
    mockTelemetryService.getVehiclesStatus.mockResolvedValue(vehicles);

    const result = await controller.getVehiclesStatus();

    expect(result).toEqual(vehicles);
  });

  it('should delegate getVehicleHistory to service', async () => {
    const history = [{ id: 'evt-1' }];
    mockTelemetryService.getVehicleHistory.mockResolvedValue(history);

    const result = await controller.getVehicleHistory('veh-1', 100);

    expect(result).toEqual(history);
    expect(mockTelemetryService.getVehicleHistory).toHaveBeenCalledWith(
      'veh-1',
      100,
    );
  });

  it('should delegate getActiveAlerts to service', async () => {
    const alerts = [{ id: 'alert-1' }];
    mockTelemetryService.getActiveAlerts.mockResolvedValue(alerts);

    const result = await controller.getActiveAlerts();

    expect(result).toEqual(alerts);
  });
});
