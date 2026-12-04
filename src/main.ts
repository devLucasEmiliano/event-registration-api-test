import { ConsoleLogger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { requestLogger } from './common/request-logger.middleware.js';
import { createOpenApiDocument } from './openapi.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    // Logs em JSON, uma linha por evento, para a plataforma de logs filtrar por campo.
    logger: new ConsoleLogger({ json: true }),
  });
  // No contêiner, o docker stop manda SIGTERM: fecha o banco e o agendador antes de sair.
  app.enableShutdownHooks();
  // Cabeçalhos de segurança, como nosniff e frame-ancestors, em toda resposta.
  // Sem upgrade-insecure-requests: o Swagger UI servido por http fora de
  // localhost pediria os próprios arquivos por https e não carregaria.
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
    }),
  );
  app.use(requestLogger);

  // persistAuthorization: a chave colada em Authorize continua lá depois de recarregar a página.
  SwaggerModule.setup('docs', app, () => createOpenApiDocument(app), {
    swaggerOptions: { persistAuthorization: true },
  });

  await app.listen(app.get(ConfigService).getOrThrow<number>('PORT'));
}
await bootstrap();
