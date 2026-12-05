import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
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
import { AdminOnly, ApiKeyAuth } from '../common/auth/api-key.decorators.js';
import { ErrorResponseDto } from '../common/dto/error-response.dto.js';
import { ListPaymentsQueryDto } from './dto/list-payments-query.dto.js';
import { PaymentListResponseDto } from './dto/payment-list-response.dto.js';
import { PaymentResponseDto } from './dto/payment-response.dto.js';
import { PaymentsService } from './payments.service.js';

// Base dos exemplos de resposta do histórico, da aprovação e da recusa.
const paymentExample = {
  id: '5b1d9c3e-7f2a-4e8b-a6d0-2c4f8e1b9a73',
  registrationId: '8a6e0804-2bd0-4672-b79d-d97027f9071a',
  amountCents: 15000,
  method: 'pix',
  status: 'pending',
  gatewayPaymentId: 'payments_0123456789abcdef',
  pixCode: 'SIMULATED_PIX_NOT_PAYABLE_payments_0123456789abcdef',
  failureReason: null,
  paidAt: null,
  refundedAt: null,
  createdAt: '2026-12-10T12:05:00.000Z',
};

@ApiTags('Payments')
@ApiKeyAuth()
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

  @Get('payments')
  // O histórico mostra os pagamentos de todos os participantes.
  @AdminOnly()
  @ApiOperation({
    summary: 'Lista o histórico de pagamentos',
    description:
      'Devolve os pagamentos gravados no banco da API, do mais recente para o mais antigo, com filtros opcionais e paginação por `limit` e `offset`. Os filtros se combinam: cada um que for informado restringe o resultado.',
  })
  @ApiOkResponse({
    description: 'Página do histórico, com o total sem paginação.',
    type: PaymentListResponseDto,
    example: {
      items: [paymentExample],
      total: 1,
      limit: 20,
      offset: 0,
    },
  })
  @ApiBadRequestResponse({
    description:
      'Filtro inválido ou não declarado. `details` lista os parâmetros recusados.',
    type: ErrorResponseDto,
    example: {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Dados inválidos.',
      details: [
        {
          field: 'status',
          messages: [
            'status must be one of the following values: pending, approved, declined, failed, expired, cancelled, refunded',
          ],
        },
      ],
    },
  })
  async findAll(
    @Query() query: ListPaymentsQueryDto,
  ): Promise<PaymentListResponseDto> {
    const [payments, total] = await this.paymentsService.findAll(query);
    return {
      items: payments.map((payment) => PaymentResponseDto.fromEntity(payment)),
      total,
      limit: query.limit,
      offset: query.offset,
    };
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

  @Post('payments/:id/approve')
  @HttpCode(200)
  @AdminOnly()
  @ApiOperation({
    summary: 'Aprova um pagamento pendente',
    description:
      'Faz o papel da notificação de pagamento aprovado que um gateway real enviaria, porque no staging não há pagador nem webhook. A requisição não tem corpo. A API chama a aprovação no gateway Juntos Se Faz e, se ele responder com sucesso, grava o pagamento como `approved` e a inscrição como `confirmed`, na mesma transação. O pagamento precisa estar `pending` e já registrado no gateway, e a reserva da inscrição precisa estar no prazo. Se o gateway falhar ou não responder a tempo, nada muda.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'ID do pagamento.' })
  @ApiOkResponse({
    description: 'Pagamento aprovado e inscrição confirmada.',
    type: PaymentResponseDto,
    example: {
      ...paymentExample,
      status: 'approved',
      paidAt: '2026-12-10T12:08:00.000Z',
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
    description: 'Não existe pagamento com esse ID.',
    type: ErrorResponseDto,
    example: {
      statusCode: 404,
      code: 'PAYMENT_NOT_FOUND',
      message: 'Pagamento não encontrado.',
      details: [],
    },
  })
  @ApiConflictResponse({
    description:
      'O pagamento não pode ser aprovado: não está pendente ou ainda não foi registrado no gateway, a inscrição não está pendente ou a reserva venceu.',
    type: ErrorResponseDto,
    examples: {
      PAYMENT_NOT_PENDING: {
        summary: 'Pagamento não está pendente',
        value: {
          statusCode: 409,
          code: 'PAYMENT_NOT_PENDING',
          message: 'O pagamento não está pendente.',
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
    },
  })
  @ApiBadGatewayResponse({
    description:
      'O gateway recusou a chamada ou respondeu com erro. Nada é gravado.',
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
  async approve(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PaymentResponseDto> {
    return PaymentResponseDto.fromEntity(
      await this.paymentsService.approve(id),
    );
  }

  @Post('payments/:id/decline')
  @HttpCode(200)
  @AdminOnly()
  @ApiOperation({
    summary: 'Recusa um pagamento pendente',
    description:
      'Faz o papel da notificação de pagamento recusado que um gateway real enviaria, porque no staging não há pagador nem webhook. A requisição não tem corpo. A API chama a recusa no gateway Juntos Se Faz e, se ele responder com sucesso, grava o pagamento como `declined`. O pagamento precisa estar `pending`, e a reserva da inscrição, no prazo. Um pagamento que ainda não foi registrado no gateway é recusado só na API, sem chamar o gateway. A inscrição segue `pending` e aceita um novo pagamento enquanto a reserva estiver no prazo. Se o gateway falhar ou não responder a tempo, nada muda.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'ID do pagamento.' })
  @ApiOkResponse({
    description: 'Pagamento recusado. A inscrição segue pendente.',
    type: PaymentResponseDto,
    example: { ...paymentExample, status: 'declined' },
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
  @ApiConflictResponse({
    description:
      'O pagamento não pode ser recusado: não está pendente, a inscrição não está pendente ou a reserva venceu.',
    type: ErrorResponseDto,
    examples: {
      PAYMENT_NOT_PENDING: {
        summary: 'Pagamento não está pendente',
        value: {
          statusCode: 409,
          code: 'PAYMENT_NOT_PENDING',
          message: 'O pagamento não está pendente.',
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
    },
  })
  @ApiBadGatewayResponse({
    description:
      'O gateway recusou a chamada ou respondeu com erro. Nada é gravado.',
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
  async decline(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PaymentResponseDto> {
    return PaymentResponseDto.fromEntity(
      await this.paymentsService.decline(id),
    );
  }
}
