import { Test, TestingModule } from '@nestjs/testing';
import { VehiclesController } from './vehicles.controller';
import { VehiclesService } from './vehicles.service';

describe('VehiclesController', () => {
  let controller: VehiclesController;

  const mockVehiclesService = {
    create: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
    remove: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [VehiclesController],
      providers: [
        { provide: VehiclesService, useValue: mockVehiclesService },
      ],
    }).compile();

    controller = module.get<VehiclesController>(VehiclesController);
  });

  it('should delegate create to service', async () => {
    const dto = { licensePlate: 'ABC-123' };
    mockVehiclesService.create.mockResolvedValue({ id: 'veh-1', ...dto });

    const result = await controller.create(dto);

    expect(result).toEqual({ id: 'veh-1', ...dto });
    expect(mockVehiclesService.create).toHaveBeenCalledWith(dto);
  });

  it('should delegate findAll to service', async () => {
    const vehicles = [{ id: 'veh-1' }];
    mockVehiclesService.findAll.mockResolvedValue(vehicles);

    expect(await controller.findAll()).toEqual(vehicles);
  });

  it('should delegate findOne to service', async () => {
    const vehicle = { id: 'veh-1' };
    mockVehiclesService.findOne.mockResolvedValue(vehicle);

    expect(await controller.findOne('veh-1')).toEqual(vehicle);
  });

  it('should delegate remove to service', async () => {
    const vehicle = { id: 'veh-1' };
    mockVehiclesService.remove.mockResolvedValue(vehicle);

    expect(await controller.remove('veh-1')).toEqual(vehicle);
  });
});
