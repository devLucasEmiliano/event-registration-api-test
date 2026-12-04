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
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { AdminOnly, ApiKeyAuth } from '../common/auth/api-key.decorators.js';
import { ErrorResponseDto } from '../common/dto/error-response.dto.js';
import { CreateEventDto } from './dto/create-event.dto.js';
import { EventResponseDto } from './dto/event-response.dto.js';
import { EventsService } from './events.service.js';

@ApiTags('Events')
@ApiKeyAuth()
@Controller('events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Post()
  @AdminOnly()
  @ApiOperation({
    summary: 'Cria um evento',
    description:
      'Cadastra um evento pago. O início precisa estar no futuro e o preço é informado em centavos.',
  })
  @ApiCreatedResponse({
    description: 'Evento criado.',
    type: EventResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Dados inválidos. `details` lista os campos recusados.',
    type: ErrorResponseDto,
    example: {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Dados inválidos.',
      details: [
        { field: 'capacity', messages: ['capacity must not be less than 1'] },
      ],
    },
  })
  async create(@Body() dto: CreateEventDto): Promise<EventResponseDto> {
    // Evento novo não tem inscrições, então nenhuma vaga está ocupada.
    return EventResponseDto.fromEntity(await this.eventsService.create(dto), 0);
  }

  @Get()
  @ApiOperation({
    summary: 'Lista os eventos',
    description:
      'Devolve todos os eventos, do início mais próximo ao mais distante, com as vagas disponíveis de cada um.',
  })
  @ApiOkResponse({ description: 'Lista de eventos.', type: [EventResponseDto] })
  async findAll(): Promise<EventResponseDto[]> {
    const events = await this.eventsService.findAll();
    const occupied = await this.eventsService.occupiedSeats(
      events.map((event) => event.id),
      new Date(),
    );
    return events.map((event) =>
      EventResponseDto.fromEntity(event, occupied.get(event.id) ?? 0),
    );
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consulta um evento',
    description:
      'Devolve o evento com as vagas disponíveis no momento (`availableSeats`).',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'ID do evento.' })
  @ApiOkResponse({ description: 'Evento encontrado.', type: EventResponseDto })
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
    description: 'Não existe evento com esse ID.',
    type: ErrorResponseDto,
    example: {
      statusCode: 404,
      code: 'EVENT_NOT_FOUND',
      message: 'Evento não encontrado.',
      details: [],
    },
  })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<EventResponseDto> {
    const event = await this.eventsService.findOne(id);
    const occupied = await this.eventsService.occupiedSeats([id], new Date());
    return EventResponseDto.fromEntity(event, occupied.get(id) ?? 0);
  }
}
