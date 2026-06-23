import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { VehiclesService } from './vehicles.service';
import { PrismaService } from '../../config/prisma/prisma.service';

describe('VehiclesService', () => {
  let service: VehiclesService;

  const mockPrisma = {
    vehicle: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      delete: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        VehiclesService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<VehiclesService>(VehiclesService);
  });

  describe('create', () => {
    it('should create a vehicle', async () => {
      const dto = { licensePlate: 'ABC-123', driverName: 'Juan' };
      const created = { id: 'veh-1', ...dto };
      mockPrisma.vehicle.create.mockResolvedValue(created);

      const result = await service.create(dto);

      expect(result).toEqual(created);
      expect(mockPrisma.vehicle.create).toHaveBeenCalledWith({ data: dto });
    });
  });

  describe('findAll', () => {
    it('should return all vehicles ordered by createdAt desc', async () => {
      const vehicles = [{ id: 'veh-1' }, { id: 'veh-2' }];
      mockPrisma.vehicle.findMany.mockResolvedValue(vehicles);

      const result = await service.findAll();

      expect(result).toEqual(vehicles);
      expect(mockPrisma.vehicle.findMany).toHaveBeenCalledWith({
        orderBy: { createdAt: 'desc' },
      });
    });
  });

  describe('findOne', () => {
    it('should return a vehicle when found', async () => {
      const vehicle = { id: 'veh-1', licensePlate: 'ABC-123' };
      mockPrisma.vehicle.findUnique.mockResolvedValue(vehicle);

      const result = await service.findOne('veh-1');

      expect(result).toEqual(vehicle);
    });

    it('should throw NotFoundException when vehicle does not exist', async () => {
      mockPrisma.vehicle.findUnique.mockResolvedValue(null);

      await expect(service.findOne('unknown')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('remove', () => {
    it('should delete an existing vehicle', async () => {
      const vehicle = { id: 'veh-1' };
      mockPrisma.vehicle.findUnique.mockResolvedValue(vehicle);
      mockPrisma.vehicle.delete.mockResolvedValue(vehicle);

      const result = await service.remove('veh-1');

      expect(result).toEqual(vehicle);
      expect(mockPrisma.vehicle.delete).toHaveBeenCalledWith({
        where: { id: 'veh-1' },
      });
    });

    it('should throw NotFoundException when deleting non-existent vehicle', async () => {
      mockPrisma.vehicle.findUnique.mockResolvedValue(null);

      await expect(service.remove('unknown')).rejects.toThrow(
        NotFoundException,
      );
      expect(mockPrisma.vehicle.delete).not.toHaveBeenCalled();
    });
  });
});
