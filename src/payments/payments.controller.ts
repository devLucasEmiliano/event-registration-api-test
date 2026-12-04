import { Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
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
import { ErrorResponseDto } from '../common/dto/error-response.dto.js';
import { PaymentResponseDto } from './dto/payment-response.dto.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('Payments')
// Sem prefixo: as rotas ficam em /registrations/:id/payments e /payments/:id.
@Controller()
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('registrations/:id/payments')
  @ApiOperation({
    summary: 'Cria um pagamento Pix para a inscrição',
    description:
      'Registra o pagamento no gateway Juntos Se Faz (staging) e devolve o `pixCode`. A requisição não tem corpo. O valor é o preço gravado na inscrição, não o preço atual do evento. A inscrição precisa estar `pending`, dentro do prazo da reserva e sem outro pagamento pendente, e o evento não pode ter começado. Se o gateway falhar ou não responder a tempo, o pagamento fica gravado como `failed`, com o motivo em `failureReason`, e a inscrição aceita uma nova tentativa.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'ID da inscrição.' })
  @ApiCreatedResponse({
    description: 'Pagamento criado no gateway, aguardando a confirmação.',
    type: PaymentResponseDto,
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
      'A inscrição não aceita pagamento agora: o evento já começou, a inscrição não está pendente, a reserva venceu ou já existe um pagamento pendente.',
    type: ErrorResponseDto,
    examples: {
      EVENT_ALREADY_STARTED: {
        summary: 'Evento já começou',
        value: {
          statusCode: 409,
          code: 'EVENT_ALREADY_STARTED',
          message: 'O evento já começou.',
          details: [],
        },
      },
      REGISTRATION_NOT_PENDING: {
        summary: 'Inscrição não está pendente',
        value: {
          statusCode: 409,
          code: 'REGISTRATION_NOT_PENDING',
          message: 'A inscrição não está pendente.',
          details: [],
        },
      },
      RESERVATION_EXPIRED: {
        summary: 'Reserva vencida',
        value: {
          statusCode: 409,
          code: 'RESERVATION_EXPIRED',
          message: 'O prazo da reserva venceu.',
          details: [],
        },
      },
      PAYMENT_ALREADY_PENDING: {
        summary: 'Já existe pagamento pendente',
        value: {
          statusCode: 409,
          code: 'PAYMENT_ALREADY_PENDING',
          message: 'A inscrição já tem um pagamento pendente.',
          details: [],
        },
      },
    },
  })
  @ApiBadGatewayResponse({
    description:
      'O gateway recusou a chamada ou respondeu com erro. O pagamento fica `failed`, com `failureReason` igual a `GATEWAY_ERROR`.',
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
      'O gateway não respondeu dentro de `GATEWAY_TIMEOUT_MS`. O pagamento fica `failed`, com `failureReason` igual a `GATEWAY_TIMEOUT`.',
    type: ErrorResponseDto,
    example: {
      statusCode: 504,
      code: 'GATEWAY_TIMEOUT',
      message: 'O gateway de pagamento não respondeu a tempo.',
      details: [],
    },
  })
  async create(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PaymentResponseDto> {
    return PaymentResponseDto.fromEntity(await this.paymentsService.create(id));
  }

  @Get('payments/:id')
  @ApiOperation({
    summary: 'Consulta um pagamento',
    description:
      'Devolve o pagamento como está gravado no banco da API. O gateway não é consultado, porque o staging não guarda os pagamentos.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'ID do pagamento.' })
  @ApiOkResponse({
    description: 'Pagamento encontrado.',
    type: PaymentResponseDto,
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
    description: 'Não existe pagamento com esse ID.',
    type: ErrorResponseDto,
    example: {
      statusCode: 404,
      code: 'PAYMENT_NOT_FOUND',
      message: 'Pagamento não encontrado.',
      details: [],
    },
  })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PaymentResponseDto> {
    return PaymentResponseDto.fromEntity(
      await this.paymentsService.findOne(id),
    );
  }
}
