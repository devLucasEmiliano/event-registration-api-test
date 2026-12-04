import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { DomainError } from '../common/errors/domain.error.js';
import { Event } from '../events/entities/event.entity.js';
import { GatewayClient } from '../gateway/gateway.client.js';
import { GatewayError } from '../gateway/gateway.errors.js';
import { Registration } from '../registrations/entities/registration.entity.js';
import type { ListPaymentsQueryDto } from './dto/list-payments-query.dto.js';
import { Payment } from './entities/payment.entity.js';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly gateway: GatewayClient,
    @InjectRepository(Payment)
    private readonly payments: Repository<Payment>,
  ) {}

  async findOne(id: string): Promise<Payment> {
    const payment = await this.payments.findOneBy({ id });
    if (!payment) {
      throw new DomainError('PAYMENT_NOT_FOUND', 'Pagamento não encontrado.');
    }
    return payment;
  }

  // Histórico: do mais recente para o mais antigo. O id desempata pagamentos
  // criados no mesmo instante, para a paginação não repetir nem pular linhas.
  async findAll(query: ListPaymentsQueryDto): Promise<[Payment[], number]> {
    const qb = this.payments
      .createQueryBuilder('payment')
      .orderBy('payment.createdAt', 'DESC')
      .addOrderBy('payment.id', 'DESC')
      .limit(query.limit)
      .offset(query.offset);

    if (query.status) {
      qb.andWhere('payment.status = :status', { status: query.status });
    }
    if (query.registrationId) {
      qb.andWhere('payment.registrationId = :registrationId', {
        registrationId: query.registrationId,
      });
    }
    if (query.eventId) {
      qb.innerJoin('payment.registration', 'registration').andWhere(
        'registration.eventId = :eventId',
        { eventId: query.eventId },
      );
    }
    if (query.createdFrom) {
      qb.andWhere('payment.createdAt >= :createdFrom', {
        createdFrom: query.createdFrom,
      });
    }
    if (query.createdTo) {
      qb.andWhere('payment.createdAt < :createdTo', {
        createdTo: query.createdTo,
      });
    }

    return qb.getManyAndCount();
  }

  // Duas etapas: o pagamento é gravado antes da chamada ao gateway, para que
  // uma falha do gateway também fique registrada.
  async create(registrationId: string): Promise<Payment> {
    const payment = await this.dataSource.transaction(async (manager) => {
      // Pedidos simultâneos para a mesma inscrição esperam aqui e depois
      // enxergam o pagamento pendente.
      const registration = await this.lockRegistration(manager, registrationId);
      const event = await manager.findOneByOrFail(Event, {
        id: registration.eventId,
      });

      // Lido depois da trava: a espera por ela não deixa o relógio para trás.
      const now = new Date();
      if (event.startsAt <= now) {
        throw new DomainError('EVENT_ALREADY_STARTED', 'O evento já começou.');
      }
      registration.assertAcceptsPayment(now);
      if (
        await manager.existsBy(Payment, { registrationId, status: 'pending' })
      ) {
        throw new DomainError(
          'PAYMENT_ALREADY_PENDING',
          'A inscrição já tem um pagamento pendente.',
        );
      }

      return manager.save(
        manager.create(Payment, {
          registrationId,
          // Cobra o preço gravado na inscrição, não o preço atual do evento.
          amountCents: registration.priceCents,
          method: 'pix',
          status: 'pending',
          gatewayPaymentId: null,
          pixCode: null,
          failureReason: null,
          paidAt: null,
          refundedAt: null,
        }),
      );
    });

    // A chamada HTTP fica fora da transação, então um cancelamento ou uma
    // expiração pode encerrar o pagamento enquanto o gateway responde.
    try {
      const created = await this.gateway.createPixPayment({
        amountCents: payment.amountCents,
        reference: payment.id,
      });
      payment.gatewayPaymentId = created.id;
      payment.pixCode = created.pixCode;
    } catch (error) {
      if (!(error instanceof GatewayError)) {
        throw error;
      }
      payment.fail(error.code);
      await this.dataSource.transaction(async (manager) => {
        await this.lockRegistration(manager, payment.registrationId);
        // Só vira failed se ninguém encerrou o pagamento nesse meio-tempo.
        await manager.update(
          Payment,
          { id: payment.id, status: 'pending' },
          { status: payment.status, failureReason: payment.failureReason },
        );
      });
      throw error;
    }
    await this.dataSource.transaction(async (manager) => {
      await this.lockRegistration(manager, payment.registrationId);
      // Filtra só pelo id: só esta etapa grava essas duas colunas, então não
      // desfaz um cancelamento, e o ID da cobrança no gateway nunca se perde.
      await manager.update(Payment, payment.id, {
        gatewayPaymentId: payment.gatewayPaymentId,
        pixCode: payment.pixCode,
      });
    });
    // Devolve o que está gravado: o status pode ter mudado durante a chamada.
    return this.findOne(payment.id);
  }

  // A chamada ao gateway fica dentro da transação: se ela falhar, nada é
  // gravado.
  async approve(id: string): Promise<Payment> {
    const { registrationId } = await this.findOne(id);
    return this.dataSource.transaction(async (manager) => {
      const registration = await this.lockRegistration(manager, registrationId);
      // Relido com a trava: o pagamento lido acima pode já ter mudado.
      const payment = await manager.findOneByOrFail(Payment, { id });

      const now = new Date();
      // O pagamento é conferido antes da inscrição: numa segunda aprovação, a
      // inscrição já está confirmed, mas o erro certo é PAYMENT_NOT_PENDING.
      payment.approve(now);
      if (payment.gatewayPaymentId === null) {
        throw new DomainError(
          'PAYMENT_NOT_PENDING',
          'O pagamento ainda não foi registrado no gateway.',
        );
      }
      registration.confirm(now);
      await this.gateway.approve(payment.gatewayPaymentId);
      await manager.save(registration);
      return manager.save(payment);
    });
  }

  // Como em approve, se o gateway falhar nada é gravado. A inscrição não muda:
  // segue pendente e aceita nova tentativa enquanto a reserva estiver no prazo.
  async decline(id: string): Promise<Payment> {
    const { registrationId } = await this.findOne(id);
    return this.dataSource.transaction(async (manager) => {
      const registration = await this.lockRegistration(manager, registrationId);
      // Relido com a trava: o pagamento lido acima pode já ter mudado.
      const payment = await manager.findOneByOrFail(Payment, { id });

      const now = new Date();
      // Mesma ordem de approve: o pagamento primeiro, depois a inscrição. Uma
      // reserva vencida fica para a expiração, que grava expired, não declined.
      payment.decline();
      registration.assertAcceptsPayment(now);
      // Sem ID, a cobrança ainda não existe no gateway: não há o que recusar lá.
      if (payment.gatewayPaymentId !== null) {
        await this.gateway.decline(payment.gatewayPaymentId);
      }
      return manager.save(payment);
    });
  }

  // As duas operações abaixo rodam na transação de quem já travou a inscrição:
  // o pagamento é lido e gravado com esse manager, depois da trava.
  async cancelPending(
    registrationId: string,
    manager: EntityManager,
  ): Promise<void> {
    const payment = await manager.findOneBy(Payment, {
      registrationId,
      status: 'pending',
    });
    if (!payment) {
      return;
    }
    payment.cancel();
    // Sem ID, a cobrança ainda não existe no gateway: cancela só aqui.
    if (payment.gatewayPaymentId !== null) {
      await this.gateway.cancel(payment.gatewayPaymentId);
    }
    await manager.save(payment);
  }

  async refundApproved(
    registrationId: string,
    now: Date,
    manager: EntityManager,
  ): Promise<void> {
    const payment = await manager.findOneBy(Payment, {
      registrationId,
      status: 'approved',
    });
    // approve exige o ID do gateway, então um pagamento aprovado sempre o tem.
    if (!payment?.gatewayPaymentId) {
      throw new DomainError(
        'PAYMENT_NOT_APPROVED',
        'A inscrição não tem pagamento aprovado.',
      );
    }
    payment.refund(now);
    await this.gateway.refund(payment.gatewayPaymentId);
    await manager.save(payment);
  }

  // Expira os pagamentos pendentes de inscrições já expiradas. Cada um tem a
  // própria transação: uma falha deixa só aquele pendente, para a próxima
  // execução tentar de novo, e não impede os outros.
  async expireStale(): Promise<void> {
    const stale = await this.payments.findBy({
      status: 'pending',
      registration: { status: 'expired' },
    });
    for (const { id, registrationId } of stale) {
      try {
        await this.dataSource.transaction(async (manager) => {
          await this.lockRegistration(manager, registrationId);
          // Relido com a trava: pode ter sido encerrado depois da busca acima.
          const payment = await manager.findOneByOrFail(Payment, { id });
          if (payment.status !== 'pending') {
            return;
          }
          payment.expire();
          // Sem ID, a cobrança ainda não existe no gateway: expira só aqui.
          if (payment.gatewayPaymentId !== null) {
            await this.gateway.expire(payment.gatewayPaymentId);
          }
          await manager.save(payment);
        });
      } catch (error) {
        this.logger.error(`Failed to expire payment ${id}`, error);
      }
    }
  }

  // Toda operação sobre um pagamento começa por esta trava, que dura até o fim
  // da transação. Assim duas operações na mesma inscrição nunca se cruzam, e
  // quem relê o pagamento depois dela não desfaz a gravação de outra.
  private async lockRegistration(
    manager: EntityManager,
    id: string,
  ): Promise<Registration> {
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
    return registration;
  }
}
