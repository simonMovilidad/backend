import { Test, TestingModule } from '@nestjs/testing';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';

describe('AiController', () => {
  let controller: AiController;

  const mockAiService = {
    query: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AiController],
      providers: [{ provide: AiService, useValue: mockAiService }],
    }).compile();

    controller = module.get<AiController>(AiController);
  });

  it('should delegate chat query to AiService', async () => {
    const response = { answer: 'Hay 3 vehículos en movimiento.' };
    mockAiService.query.mockResolvedValue(response);

    const result = await controller.chat({
      query: '¿Cuántos vehículos hay en movimiento?',
    });

    expect(result).toEqual(response);
    expect(mockAiService.query).toHaveBeenCalledWith(
      '¿Cuántos vehículos hay en movimiento?',
    );
  });
});
