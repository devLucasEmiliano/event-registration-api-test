import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { DomainError } from '../common/errors/domain.error.js';
import { Registration } from '../registrations/entities/registration.entity.js';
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

  // Vagas ocupadas por evento. Uma reserva vencida deixa de contar na hora,
  // mesmo antes de o status virar expired. Recebe o manager para rodar
  // dentro da transação de quem chama.
  async occupiedSeats(
    eventIds: string[],
    now: Date,
    manager: EntityManager = this.events.manager,
  ): Promise<Map<string, number>> {
    if (eventIds.length === 0) {
      return new Map();
    }
    const rows = await manager
      .createQueryBuilder(Registration, 'registration')
      .select('registration.eventId', 'eventId')
      .addSelect('COUNT(*)', 'count')
      .where('registration.eventId IN (:...eventIds)', { eventIds })
      .andWhere(
        "(registration.status = 'confirmed' OR (registration.status = 'pending' AND registration.expiresAt > :now))",
        { now },
      )
      .groupBy('registration.eventId')
      .getRawMany<{ eventId: string; count: string }>();
    // COUNT volta como string pelo driver pg (bigint).
    return new Map(rows.map((row) => [row.eventId, Number(row.count)]));
  }
}
