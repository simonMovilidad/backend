import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Global validation pipe — automatically validates all incoming DTOs
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,      // strips unknown fields
      forbidNonWhitelisted: false, // don't reject — mobile may send extra metadata
      transform: true,
    }),
  );

  // CORS for portal and mobile development
  app.enableCors({ origin: '*' });

  // Swagger setup
  const config = new DocumentBuilder()
    .setTitle('Simon Movilidad Telemetry API')
    .setDescription('The core telemetry and fleet management API')
    .setVersion('1.0')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT || 3002;
  await app.listen(port);
  console.log(`🚀 Backend running on http://localhost:${port}`);
}

bootstrap();
