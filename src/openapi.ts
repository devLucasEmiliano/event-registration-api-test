import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';

// Monta o documento OpenAPI. O main.ts serve a UI com ele e o teste e2e
// confere o mesmo documento.
export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('API de inscrição em eventos')
    .setDescription('Inscrição paga em eventos, com pagamento via Pix.')
    .setVersion('1.0')
    .build();
  return SwaggerModule.createDocument(app, config);
}
