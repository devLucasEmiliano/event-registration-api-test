import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { DomainError } from '../common/errors/domain.error.js';
import { Event } from '../events/entities/event.entity.js';
import { GatewayClient } from '../gateway/gateway.client.js';
import { GatewayError } from '../gateway/gateway.errors.js';
import { Registration } from '../registrations/entities/registration.entity.js';
import { Payment } from './entities/payment.entity.js';

@Injectable()
export class PaymentsService {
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

  // Duas etapas: o pagamento é gravado antes da chamada ao gateway, para que
  // uma falha do gateway também fique registrada.
  async create(registrationId: string): Promise<Payment> {
    const payment = await this.dataSource.transaction(async (manager) => {
      // Trava a inscrição até o fim da transação. Pedidos simultâneos para a
      // mesma inscrição esperam aqui e depois enxergam o pagamento pendente.
      const registration = await manager.findOne(Registration, {
        where: { id: registrationId },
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

    // A chamada HTTP fica fora da transação. Por isso cada gravação abaixo só
    // vale se o pagamento ainda estiver pending: um cancelamento ou uma
    // expiração pode tê-lo encerrado enquanto o gateway respondia.
    const stillPending = { id: payment.id, status: 'pending' } as const;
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
      await this.payments.update(stillPending, {
        status: payment.status,
        failureReason: payment.failureReason,
      });
      throw error;
    }
    await this.payments.update(stillPending, {
      gatewayPaymentId: payment.gatewayPaymentId,
      pixCode: payment.pixCode,
    });
    return payment;
  }
}
