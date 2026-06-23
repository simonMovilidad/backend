import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '../config/prisma/prisma.module';
import { KafkaModule } from './kafka/kafka.module';
import { TelemetryModule } from './telemetry/telemetry.module';
import { VehiclesModule } from './vehicles/vehicles.module';
import { EventsModule } from '../config/webSocket/events/events.module';
import { AiModule } from './ai/ai.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    KafkaModule,
    EventsModule,
    VehiclesModule,
    TelemetryModule,
    AiModule,
  ],
})
export class AppModule {}
