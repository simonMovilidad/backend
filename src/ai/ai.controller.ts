import { Controller, Post, Body } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { AiService } from './ai.service';
import { ChatQueryDto } from './dto/chat-query.dto';

@ApiTags('Agentic AI')
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  /**
   * POST /ai/chat
   * Accepts a natural language question and returns an intelligent answer
   * based on live fleet data from TimescaleDB.
   *
   * Example: { "query": "¿Qué vehículos llevan detenidos más de 20 minutos?" }
   */
  @Post('chat')
  @ApiOperation({ summary: 'Chat with the Fleet AI Copilot' })
  @ApiResponse({ status: 200, description: 'The AI generated answer based on real-time data.' })
  async chat(@Body() dto: ChatQueryDto) {
    return this.aiService.query(dto.query);
  }
}
