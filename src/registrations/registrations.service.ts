import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, LessThanOrEqual, MoreThan, Repository } from 'typeorm';
import { DomainError } from '../common/errors/domain.error.js';
import { Event } from '../events/entities/event.entity.js';
import { EventsService } from '../events/events.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { CreateRegistrationDto } from './dto/create-registration.dto.js';
import { Registration } from './entities/registration.entity.js';

// Uma inscrição confirmada só pode ser cancelada até 24 horas antes do evento.
const CANCELLATION_DEADLINE_MS = 24 * 60 * 60_000;

@Injectable()
export class RegistrationsService {
  private readonly logger = new Logger(RegistrationsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly eventsService: EventsService,
    private readonly paymentsService: PaymentsService,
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

  // Como nas operações de pagamento, a chamada ao gateway fica dentro da
  // transação: se ela falhar, nada é gravado.
  async cancel(id: string): Promise<Registration> {
    await this.dataSource.transaction(async (manager) => {
      // A mesma trava das operações de pagamento: cancelar e aprovar a mesma
      // inscrição ao mesmo tempo nunca se cruzam.
      const registration = await manager.findOne(Registration, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!registration) {
        throw new DomainError(
          'REGISTRATION_NOT_FOUND',
          'Inscrição não encontrada.',
        );
      }
      const event = await manager.findOneByOrFail(Event, {
        id: registration.eventId,
      });

      // Lido depois da trava: a espera por ela não deixa o relógio para trás.
      const now = new Date();
      const wasConfirmed = registration.status === 'confirmed';
      if (
        wasConfirmed &&
        event.startsAt.getTime() - now.getTime() < CANCELLATION_DEADLINE_MS
      ) {
        throw new DomainError(
          'CANCELLATION_DEADLINE_PASSED',
          'O cancelamento só é permitido até 24 horas antes do evento.',
        );
      }
      // Recusa expired e cancelled antes de qualquer chamada ao gateway.
      registration.cancel(now);
      if (wasConfirmed) {
        await this.paymentsService.refundApproved(id, now, manager);
      } else {
        await this.paymentsService.cancelPending(id, manager);
      }
      await manager.save(registration);
    });
    // Devolve o que ficou gravado, já com os pagamentos.
    return this.findOne(id);
  }

  // As consultas de vagas e de inscrição ativa já ignoram reservas vencidas;
  // aqui só o status é atualizado. A inscrição expira numa transação e o
  // pagamento em outra, então uma falha do gateway não segura a inscrição.
  async expireOverdue(now: Date): Promise<void> {
    const overdue = await this.registrations.findBy({
      status: 'pending',
      expiresAt: LessThanOrEqual(now),
    });
    for (const { id } of overdue) {
      try {
        await this.dataSource.transaction(async (manager) => {
          const registration = await manager.findOne(Registration, {
            where: { id },
            lock: { mode: 'pessimistic_write' },
          });
          // Conferido de novo com a trava: pode ter sido confirmada ou
          // cancelada depois da busca acima.
          if (registration?.status !== 'pending') {
            return;
          }
          registration.expire();
          await manager.save(registration);
        });
      } catch (error) {
        // Uma inscrição com problema não impede as outras.
        this.logger.error(`Failed to expire registration ${id}`, error);
      }
    }
    await this.paymentsService.expireStale();
  }
}
