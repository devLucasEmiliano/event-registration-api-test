import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiGatewayTimeoutResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiKeyAuth } from '../common/auth/api-key.decorators.js';
import { ErrorResponseDto } from '../common/dto/error-response.dto.js';
import { CreateRegistrationDto } from './dto/create-registration.dto.js';
import { RegistrationResponseDto } from './dto/registration-response.dto.js';
import { RegistrationsService } from './registrations.service.js';

@ApiTags('Registrations')
@ApiKeyAuth()
// Sem prefixo: as rotas ficam em /events/:eventId/registrations e /registrations/:id.
@Controller()
export class RegistrationsController {
  constructor(private readonly registrationsService: RegistrationsService) {}

  @Post('events/:eventId/registrations')
  @ApiOperation({
    summary: 'Inscreve um participante em um evento',
    description:
      'Cria a inscrição com status `pending` e reserva a vaga até `expiresAt`. O prazo vem de `RESERVATION_TTL_MINUTES` (padrão: 30 minutos). O valor a pagar é o preço do evento neste momento. Um e-mail só pode ter uma inscrição ativa por evento. Reservas vencidas não ocupam vaga.',
  })
  @ApiParam({ name: 'eventId', format: 'uuid', description: 'ID do evento.' })
  @ApiCreatedResponse({
    description: 'Inscrição criada e vaga reservada.',
    type: RegistrationResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'Dados inválidos ou ID do evento que não é um UUID. `details` lista os campos recusados.',
    type: ErrorResponseDto,
    examples: {
      body: {
        summary: 'Campo inválido',
        value: {
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Dados inválidos.',
          details: [
            {
              field: 'participantEmail',
              messages: ['participantEmail must be an email'],
            },
          ],
        },
      },
      eventId: {
        summary: 'ID do evento inválido',
        value: {
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Validation failed (uuid is expected)',
          details: [],
        },
      },
    },
  })
  @ApiNotFoundResponse({
    description: 'Não existe evento com esse ID.',
    type: ErrorResponseDto,
    example: {
      statusCode: 404,
      code: 'EVENT_NOT_FOUND',
      message: 'Evento não encontrado.',
      details: [],
    },
  })
  @ApiConflictResponse({
    description:
      'A inscrição foi recusada: evento lotado, evento já começou ou o e-mail já tem inscrição ativa no evento.',
    type: ErrorResponseDto,
    examples: {
      EVENT_SOLD_OUT: {
        summary: 'Evento lotado',
        value: {
          statusCode: 409,
          code: 'EVENT_SOLD_OUT',
          message: 'Não há vagas disponíveis para este evento.',
          details: [],
        },
      },
      EVENT_ALREADY_STARTED: {
        summary: 'Evento já começou',
        value: {
          statusCode: 409,
          code: 'EVENT_ALREADY_STARTED',
          message: 'O evento já começou.',
          details: [],
        },
      },
      REGISTRATION_ALREADY_EXISTS: {
        summary: 'E-mail já inscrito',
        value: {
          statusCode: 409,
          code: 'REGISTRATION_ALREADY_EXISTS',
          message: 'Este e-mail já tem uma inscrição ativa neste evento.',
          details: [],
        },
      },
    },
  })
  async create(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: CreateRegistrationDto,
  ): Promise<RegistrationResponseDto> {
    return RegistrationResponseDto.fromEntity(
      await this.registrationsService.create(eventId, dto),
    );
  }

  @Get('registrations/:id')
  @ApiOperation({
    summary: 'Consulta uma inscrição',
    description:
      'Devolve a inscrição com o status atual, o valor a pagar, o prazo da reserva e as tentativas de pagamento, em ordem de criação.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'ID da inscrição.' })
  @ApiOkResponse({
    description: 'Inscrição encontrada.',
    type: RegistrationResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'O ID informado não é um UUID.',
    type: ErrorResponseDto,
    example: {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Validation failed (uuid is expected)',
      details: [],
    },
  })
  @ApiNotFoundResponse({
    description: 'Não existe inscrição com esse ID.',
    type: ErrorResponseDto,
    example: {
      statusCode: 404,
      code: 'REGISTRATION_NOT_FOUND',
      message: 'Inscrição não encontrada.',
      details: [],
    },
  })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RegistrationResponseDto> {
    return RegistrationResponseDto.fromEntity(
      await this.registrationsService.findOne(id),
    );
  }

  @Post('registrations/:id/cancel')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Cancela uma inscrição',
    description:
      'A requisição não tem corpo. Numa inscrição `pending`, o pagamento pendente, se houver, é cancelado no gateway Juntos Se Faz e fica `cancelled`; um pagamento que ainda não foi registrado no gateway é cancelado só na API. Uma inscrição `confirmed` só pode ser cancelada até 24 horas antes do início do evento: a API pede ao gateway o reembolso integral do pagamento aprovado, que fica `refunded`. Nos dois casos a inscrição fica `cancelled` e a vaga é liberada. Inscrições `expired` ou `cancelled` não podem ser canceladas. Se o gateway falhar ou não responder a tempo, nada muda.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'ID da inscrição.' })
  @ApiOkResponse({
    description:
      'Inscrição cancelada, com os pagamentos como ficaram gravados. No exemplo, uma inscrição confirmada com o pagamento reembolsado.',
    type: RegistrationResponseDto,
    example: {
      id: '8a6e0804-2bd0-4672-b79d-d97027f9071a',
      eventId: '3f2b8c1e-5d47-4a9b-9c0e-7a1d2f6b8e90',
      participantName: 'Ana Souza',
      participantEmail: 'ana@example.com',
      priceCents: 15000,
      status: 'cancelled',
      expiresAt: '2026-12-10T12:30:00.000Z',
      confirmedAt: '2026-12-10T12:08:00.000Z',
      cancelledAt: '2026-12-11T09:00:00.000Z',
      payments: [
        {
          id: '5b1d9c3e-7f2a-4e8b-a6d0-2c4f8e1b9a73',
          registrationId: '8a6e0804-2bd0-4672-b79d-d97027f9071a',
          amountCents: 15000,
          method: 'pix',
          status: 'refunded',
          gatewayPaymentId: 'payments_0123456789abcdef',
          pixCode: 'SIMULATED_PIX_NOT_PAYABLE_payments_0123456789abcdef',
          failureReason: null,
          paidAt: '2026-12-10T12:08:00.000Z',
          refundedAt: '2026-12-11T09:00:00.000Z',
          createdAt: '2026-12-10T12:05:00.000Z',
        },
      ],
    },
  })
  @ApiBadRequestResponse({
    description: 'O ID informado não é um UUID.',
    type: ErrorResponseDto,
    example: {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Validation failed (uuid is expected)',
      details: [],
    },
  })
  @ApiNotFoundResponse({
    description: 'Não existe inscrição com esse ID.',
    type: ErrorResponseDto,
    example: {
      statusCode: 404,
      code: 'REGISTRATION_NOT_FOUND',
      message: 'Inscrição não encontrada.',
      details: [],
    },
  })
  @ApiConflictResponse({
    description:
      'A inscrição não pode ser cancelada: já foi cancelada ou expirou, faltam menos de 24 horas para o evento começar, ou está confirmada sem um pagamento aprovado para reembolsar.',
    type: ErrorResponseDto,
    examples: {
      REGISTRATION_NOT_PENDING: {
        summary: 'Inscrição cancelada ou expirada',
        value: {
          statusCode: 409,
          code: 'REGISTRATION_NOT_PENDING',
          message: 'A inscrição já foi cancelada ou expirou.',
          details: [],
        },
      },
      CANCELLATION_DEADLINE_PASSED: {
        summary: 'Menos de 24 horas para o evento',
        value: {
          statusCode: 409,
          code: 'CANCELLATION_DEADLINE_PASSED',
          message:
            'O cancelamento só é permitido até 24 horas antes do evento.',
          details: [],
        },
      },
      PAYMENT_NOT_APPROVED: {
        summary: 'Sem pagamento aprovado para reembolsar',
        value: {
          statusCode: 409,
          code: 'PAYMENT_NOT_APPROVED',
          message: 'A inscrição não tem pagamento aprovado.',
          details: [],
        },
      },
    },
  })
  @ApiBadGatewayResponse({
    description:
      'O gateway recusou o cancelamento ou o reembolso, ou respondeu com erro. Nada é gravado.',
    type: ErrorResponseDto,
    example: {
      statusCode: 502,
      code: 'GATEWAY_ERROR',
      message: 'Falha na comunicação com o gateway de pagamento.',
      details: [],
    },
  })
  @ApiGatewayTimeoutResponse({
    description:
      'O gateway não respondeu dentro de `GATEWAY_TIMEOUT_MS`. Nada é gravado.',
    type: ErrorResponseDto,
    example: {
      statusCode: 504,
      code: 'GATEWAY_TIMEOUT',
      message: 'O gateway de pagamento não respondeu a tempo.',
      details: [],
    },
  })
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RegistrationResponseDto> {
    return RegistrationResponseDto.fromEntity(
      await this.registrationsService.cancel(id),
    );
  }
}
