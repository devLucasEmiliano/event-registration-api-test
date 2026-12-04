import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DomainError } from '../common/errors/domain.error.js';
import { CreateEventDto } from './dto/create-event.dto.js';
import { Event } from './entities/event.entity.js';

@Injectable()
export class EventsService {
  constructor(
    @InjectRepository(Event)
    private readonly events: Repository<Event>,
  ) {}

  create(dto: CreateEventDto): Promise<Event> {
    return this.events.save(this.events.create(dto));
  }

  findAll(): Promise<Event[]> {
    return this.events.find({ order: { startsAt: 'ASC' } });
  }

  async findOne(id: string): Promise<Event> {
    const event = await this.events.findOneBy({ id });
    if (!event) {
      throw new DomainError('EVENT_NOT_FOUND', 'Evento não encontrado.');
    }
    return event;
  }
}
