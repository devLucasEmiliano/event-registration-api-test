import { applyDecorators, SetMetadata } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiSecurity,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ErrorResponseDto } from '../dto/error-response.dto.js';

export const ADMIN_ONLY = 'adminOnly';

// Nome do esquema de segurança registrado no documento OpenAPI.
export const API_KEY_SCHEME = 'api-key';

// Vai em cada controller: documenta no Swagger o cabeçalho e o 401 que o
// guard global devolve em todas as rotas.
export const ApiKeyAuth = () =>
  applyDecorators(
    ApiSecurity(API_KEY_SCHEME),
    ApiUnauthorizedResponse({
      description:
        'O cabeçalho `X-API-Key` não foi enviado ou a chave não existe.',
      type: ErrorResponseDto,
      example: {
        statusCode: 401,
        code: 'INVALID_API_KEY',
        message: 'Chave de acesso ausente ou inválida.',
        details: [],
      },
    }),
  );

// Rota só para a chave de administrador, com o 403 documentado no Swagger.
export const AdminOnly = () =>
  applyDecorators(
    SetMetadata(ADMIN_ONLY, true),
    ApiForbiddenResponse({
      description:
        'A chave enviada é a de cliente, e esta rota exige a de administrador.',
      type: ErrorResponseDto,
      example: {
        statusCode: 403,
        code: 'ADMIN_KEY_REQUIRED',
        message: 'Esta rota exige a chave de administrador.',
        details: [],
      },
    }),
  );
