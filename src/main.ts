import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { createOpenApiDocument } from './openapi.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // No contêiner, o docker stop manda SIGTERM: fecha o banco e o agendador antes de sair.
  app.enableShutdownHooks();

  SwaggerModule.setup('docs', app, () => createOpenApiDocument(app));

  await app.listen(app.get(ConfigService).getOrThrow<number>('PORT'));
}
await bootstrap();
