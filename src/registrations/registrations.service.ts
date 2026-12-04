import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, MoreThan, Repository } from 'typeorm';
import { DomainError } from '../common/errors/domain.error.js';
import { Event } from '../events/entities/event.entity.js';
import { EventsService } from '../events/events.service.js';
import { CreateRegistrationDto } from './dto/create-registration.dto.js';
import { Registration } from './entities/registration.entity.js';

@Injectable()
export class RegistrationsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly eventsService: EventsService,
    private readonly config: ConfigService,
    @InjectRepository(Registration)
    private readonly registrations: Repository<Registration>,
  ) {}

  async findOne(id: string): Promise<Registration> {
    const registration = await this.registrations.findOne({
      where: { id },
      relations: { payments: true },
      order: { payments: { createdAt: 'ASC' } },
    });
    if (!registration) {
      throw new DomainError(
        'REGISTRATION_NOT_FOUND',
        'Inscrição não encontrada.',
      );
    }
    return registration;
  }

  create(eventId: string, dto: CreateRegistrationDto): Promise<Registration> {
    return this.dataSource.transaction(async (manager) => {
      // Trava a linha do evento até o fim da transação. Inscrições do mesmo
      // evento esperam a vez aqui, então a contagem de vagas e a checagem do
      // e-mail abaixo nunca leem um estado que outra requisição está mudando.
      const event = await manager.findOne(Event, {
        where: { id: eventId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!event) {
        throw new DomainError('EVENT_NOT_FOUND', 'Evento não encontrado.');
      }

      // Lido depois da trava: a espera por ela não deixa o relógio para trás.
      const now = new Date();
      if (event.startsAt <= now) {
        throw new DomainError('EVENT_ALREADY_STARTED', 'O evento já começou.');
      }

      const email = dto.participantEmail;
      const hasActive = await manager.existsBy(Registration, [
        { eventId, participantEmail: email, status: 'confirmed' },
        {
          eventId,
          participantEmail: email,
          status: 'pending',
          expiresAt: MoreThan(now),
        },
      ]);
      if (hasActive) {
        throw new DomainError(
          'REGISTRATION_ALREADY_EXISTS',
          'Este e-mail já tem uma inscrição ativa neste evento.',
        );
      }

      const occupied = await this.eventsService.occupiedSeats(
        [eventId],
        now,
        manager,
      );
      if ((occupied.get(eventId) ?? 0) >= event.capacity) {
        throw new DomainError(
          'EVENT_SOLD_OUT',
          'Não há vagas disponíveis para este evento.',
        );
      }

      const ttlMinutes = this.config.getOrThrow<number>(
        'RESERVATION_TTL_MINUTES',
      );
      return manager.save(
        manager.create(Registration, {
          eventId,
          participantName: dto.participantName,
          participantEmail: email,
          // Os pagamentos cobram este valor, não o preço atual do evento.
          priceCents: event.priceCents,
          status: 'pending',
          expiresAt: new Date(now.getTime() + ttlMinutes * 60_000),
          confirmedAt: null,
          cancelledAt: null,
          payments: [],
        }),
      );
    });
  }
}
