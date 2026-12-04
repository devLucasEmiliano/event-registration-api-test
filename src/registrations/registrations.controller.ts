import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ErrorResponseDto } from '../common/dto/error-response.dto.js';
import { CreateRegistrationDto } from './dto/create-registration.dto.js';
import { RegistrationResponseDto } from './dto/registration-response.dto.js';
import { RegistrationsService } from './registrations.service.js';

@ApiTags('Registrations')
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
}
