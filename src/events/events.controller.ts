import { Body, Controller, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ErrorResponseDto } from '../common/dto/error-response.dto.js';
import { CreateEventDto } from './dto/create-event.dto.js';
import { EventResponseDto } from './dto/event-response.dto.js';
import { EventsService } from './events.service.js';

@ApiTags('Events')
@Controller('events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Post()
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
    return EventResponseDto.fromEntity(await this.eventsService.create(dto));
  }
}
