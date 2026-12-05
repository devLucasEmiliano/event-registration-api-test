import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { API_KEY_SCHEME } from './common/auth/api-key.decorators.js';

// Monta o documento OpenAPI. O main.ts serve a UI com ele e o teste e2e
// confere o mesmo documento.
export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('API de inscrição em eventos')
    .setDescription('Inscrição paga em eventos, com pagamento via Pix.')
    .setVersion('1.0')
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'X-API-Key',
        description:
          'Chave de acesso: `ADMIN_API_KEY` pode tudo; `CLIENT_API_KEY` não cria evento, não lista o histórico de pagamentos e não aprova nem recusa pagamento.',
      },
      API_KEY_SCHEME,
    )
    .build();
  return SwaggerModule.createDocument(app, config);
}
