import { INestApplication, Logger } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { In, Repository } from 'typeorm';
import type { Mock } from 'vitest';
import { Event } from './../src/events/entities/event.entity.js';
import { GatewayClient } from './../src/gateway/gateway.client.js';
import { GatewayError } from './../src/gateway/gateway.errors.js';
import { Payment } from './../src/payments/entities/payment.entity.js';
import { Registration } from './../src/registrations/entities/registration.entity.js';
import { RegistrationsService } from './../src/registrations/registrations.service.js';
import { createTestApp } from './helpers/create-test-app.js';

const eventBody = {
  name: 'Workshop de NestJS',
  startsAt: '2099-01-15T19:00:00.000Z',
  capacity: 30,
  priceCents: 4990,
};

// A expiração age sobre a tabela inteira. Prazos em 2000 e um "agora" em 2001
// fazem só as inscrições destes testes contarem como vencidas.
const overdue = new Date('2000-01-01T00:00:00.000Z');
const now = new Date('2001-01-01T00:00:00.000Z');
const insideDeadline = new Date('2002-01-01T00:00:00.000Z');

describe('Reservation expiration (e2e)', () => {
  let app: INestApplication<App>;
  let gateway: Record<keyof GatewayClient, Mock>;
  let events: Repository<Event>;
  let registrations: Repository<Registration>;
  let payments: Repository<Payment>;
  // Os testes usam o banco local, então apagam o que criaram.
  const createdEventIds: string[] = [];
  const createdRegistrationIds: string[] = [];

  async function createRegistration() {
    const event = await request(app.getHttpServer())
      .post('/events')
      .send(eventBody)
      .expect(201);
    createdEventIds.push(event.body.id);
    const registration = await request(app.getHttpServer())
      .post(`/events/${event.body.id}/registrations`)
      .send({
        participantName: 'Ana Souza',
        participantEmail: 'ana@example.com',
      })
      .expect(201);
    createdRegistrationIds.push(registration.body.id);
    return registration.body as { id: string };
  }

  // Inscrição com um pagamento pendente registrado no gateway.
  async function createPayment() {
    const registration = await createRegistration();
    const payment = await request(app.getHttpServer())
      .post(`/registrations/${registration.id}/payments`)
      .expect(201);
    return {
      registration,
      payment: payment.body as { id: string; gatewayPaymentId: string },
    };
  }

  // O prazo muda só depois do pagamento: reserva vencida não aceita pagamento.
  function setDeadline(registrationId: string, expiresAt: Date) {
    return registrations.update(registrationId, { expiresAt });
  }

  function expireOverdue() {
    return app.get(RegistrationsService).expireOverdue(now);
  }

  beforeAll(async () => {
    ({ app, gateway } = await createTestApp());
    events = app.get(getRepositoryToken(Event));
    registrations = app.get(getRepositoryToken(Registration));
    payments = app.get(getRepositoryToken(Payment));
  });

  afterAll(async () => {
    // As chaves estrangeiras são RESTRICT: pagamentos, inscrições, eventos.
    if (createdRegistrationIds.length > 0) {
      await payments.delete({ registrationId: In(createdRegistrationIds) });
      await registrations.delete(createdRegistrationIds);
    }
    if (createdEventIds.length > 0) {
      await events.delete(createdEventIds);
    }
    await app.close();
  });

  it('expires an overdue pending registration and its pending payment', async () => {
    const { registration, payment } = await createPayment();
    await setDeadline(registration.id, overdue);

    await expireOverdue();

    expect(gateway.expire).toHaveBeenCalledWith(payment.gatewayPaymentId);
    expect(
      await registrations.findOneByOrFail({ id: registration.id }),
    ).toMatchObject({ status: 'expired' });
    expect(await payments.findOneByOrFail({ id: payment.id })).toMatchObject({
      status: 'expired',
    });
  });

  it('leaves registrations inside the deadline and confirmed ones alone', async () => {
    const inside = await createPayment();
    await setDeadline(inside.registration.id, insideDeadline);
    const confirmed = await createPayment();
    await request(app.getHttpServer())
      .post(`/payments/${confirmed.payment.id}/approve`)
      .expect(200);
    // Prazo vencido, mas a inscrição já foi confirmada: não expira.
    await setDeadline(confirmed.registration.id, overdue);

    await expireOverdue();

    expect(
      await registrations.findOneByOrFail({ id: inside.registration.id }),
    ).toMatchObject({ status: 'pending' });
    expect(
      await payments.findOneByOrFail({ id: inside.payment.id }),
    ).toMatchObject({ status: 'pending' });
    expect(gateway.expire).not.toHaveBeenCalledWith(
      inside.payment.gatewayPaymentId,
    );
    expect(
      await registrations.findOneByOrFail({ id: confirmed.registration.id }),
    ).toMatchObject({ status: 'confirmed' });
    expect(
      await payments.findOneByOrFail({ id: confirmed.payment.id }),
    ).toMatchObject({ status: 'approved' });
  });

  it('expires the registration even when the gateway fails, and retries the payment next run', async () => {
    const { registration, payment } = await createPayment();
    await setDeadline(registration.id, overdue);
    // Falha só para este pagamento: outros pendentes na tabela seguem normais.
    gateway.expire.mockImplementation((id: string) =>
      id === payment.gatewayPaymentId
        ? Promise.reject(
            new GatewayError('GATEWAY_TIMEOUT', 'O gateway não respondeu.'),
          )
        : Promise.resolve(),
    );
    // Silencia o log esperado e confere que a falha foi registrada.
    const logError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});

    await expireOverdue();

    expect(
      await registrations.findOneByOrFail({ id: registration.id }),
    ).toMatchObject({ status: 'expired' });
    expect(await payments.findOneByOrFail({ id: payment.id })).toMatchObject({
      status: 'pending',
    });
    expect(logError).toHaveBeenCalledWith(
      `Failed to expire payment ${payment.id}`,
      expect.any(GatewayError),
    );

    gateway.expire.mockResolvedValue(undefined);
    await expireOverdue();

    expect(await payments.findOneByOrFail({ id: payment.id })).toMatchObject({
      status: 'expired',
    });
    expect(
      gateway.expire.mock.calls.filter(
        ([id]) => id === payment.gatewayPaymentId,
      ),
    ).toHaveLength(2);
  });

  it('expires a payment without gateway id locally', async () => {
    const registration = await createRegistration();
    // Pagamento cuja criação no gateway não terminou: ainda não tem ID lá.
    const payment = await payments.save(
      payments.create({
        registrationId: registration.id,
        amountCents: 4990,
        status: 'pending',
        gatewayPaymentId: null,
      }),
    );
    await setDeadline(registration.id, overdue);

    await expireOverdue();

    expect(await payments.findOneByOrFail({ id: payment.id })).toMatchObject({
      status: 'expired',
    });
    expect(gateway.expire).not.toHaveBeenCalledWith(null);
  });
});
