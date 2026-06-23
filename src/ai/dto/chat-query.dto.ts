import { IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ChatQueryDto {
  @ApiProperty({ example: '¿Qué vehículos llevan detenidos más de 20 minutos?', description: 'La pregunta en lenguaje natural' })
  @IsString()
  query: string;
}
