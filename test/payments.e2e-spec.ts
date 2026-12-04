import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource, In, Repository } from 'typeorm';
import type { Mock } from 'vitest';
import { Event } from './../src/events/entities/event.entity.js';
import { GatewayClient } from './../src/gateway/gateway.client.js';
import { GatewayError } from './../src/gateway/gateway.errors.js';
import { Payment } from './../src/payments/entities/payment.entity.js';
import { Registration } from './../src/registrations/entities/registration.entity.js';
import { createTestApp } from './helpers/create-test-app.js';

const eventBody = {
  name: 'Workshop de NestJS',
  startsAt: '2099-01-15T19:00:00.000Z',
  capacity: 30,
  priceCents: 4990,
};

describe('Payments (e2e)', () => {
  let app: INestApplication<App>;
  let gateway: Record<keyof GatewayClient, Mock>;
  let events: Repository<Event>;
  let registrations: Repository<Registration>;
  let payments: Repository<Payment>;
  // Os testes usam o banco local, então apagam o que criaram.
  const createdEventIds: string[] = [];
  const createdRegistrationIds: string[] = [];

  // Cada teste ganha um evento novo com uma inscrição pendente.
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
    return registration.body as { id: string; eventId: string };
  }

  function pay(registrationId: string) {
    return request(app.getHttpServer()).post(
      `/registrations/${registrationId}/payments`,
    );
  }

  // Inscrição nova com um pagamento pendente já registrado no gateway.
  async function createPayment() {
    const registration = await createRegistration();
    const payment = await pay(registration.id).expect(201);
    return {
      registration,
      payment: payment.body as { id: string; gatewayPaymentId: string },
    };
  }

  // Pagamento pendente cuja criação no gateway ainda não terminou.
  function insertPaymentWithoutGatewayId(registrationId: string) {
    return payments.save(
      payments.create({
        registrationId,
        amountCents: 4990,
        status: 'pending',
        gatewayPaymentId: null,
      }),
    );
  }

  function approve(paymentId: string) {
    return request(app.getHttpServer()).post(`/payments/${paymentId}/approve`);
  }

  function decline(paymentId: string) {
    return request(app.getHttpServer()).post(`/payments/${paymentId}/decline`);
  }

  beforeAll(async () => {
    ({ app, gateway } = await createTestApp());
    events = app.get(getRepositoryToken(Event));
    registrations = app.get(getRepositoryToken(Registration));
    payments = app.get(getRepositoryToken(Payment));
  });

  // Um teste que troca o retorno do gateway não vaza para o seguinte.
  afterEach(() => {
    vi.resetAllMocks();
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

  describe('POST /registrations/:id/payments', () => {
    it('creates a pending pix payment with the registration price', async () => {
      const registration = await createRegistration();
      // O evento fica mais caro depois da inscrição: vale o preço gravado nela.
      await events.update(registration.eventId, { priceCents: 9990 });

      const response = await pay(registration.id).expect(201);

      const created = await gateway.createPixPayment.mock.results[0].value;
      expect(response.body).toEqual({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        registrationId: registration.id,
        amountCents: 4990,
        method: 'pix',
        status: 'pending',
        gatewayPaymentId: created.id,
        pixCode: created.pixCode,
        failureReason: null,
        paidAt: null,
        refundedAt: null,
        createdAt: expect.any(String),
      });
      expect(
        await payments.findOneByOrFail({ id: response.body.id }),
      ).toMatchObject({
        status: 'pending',
        amountCents: 4990,
        gatewayPaymentId: created.id,
        pixCode: created.pixCode,
      });
    });

    it('sends the amount and our payment id as reference to the gateway', async () => {
      const registration = await createRegistration();

      const response = await pay(registration.id).expect(201);

      expect(gateway.createPixPayment).toHaveBeenCalledExactlyOnceWith({
        amountCents: 4990,
        reference: response.body.id,
      });
    });

    it('answers 400 for a registration id that is not a UUID', async () => {
      const response = await pay('abc').expect(400);

      expect(response.body.code).toBe('VALIDATION_ERROR');
    });

    it('answers 404 REGISTRATION_NOT_FOUND', async () => {
      const response = await pay(randomUUID()).expect(404);

      expect(response.body).toEqual({
        statusCode: 404,
        code: 'REGISTRATION_NOT_FOUND',
        message: 'Inscrição não encontrada.',
        details: [],
      });
      expect(gateway.createPixPayment).not.toHaveBeenCalled();
    });

    it('answers 409 PAYMENT_ALREADY_PENDING on a second request', async () => {
      const registration = await createRegistration();
      await pay(registration.id).expect(201);

      const response = await pay(registration.id).expect(409);

      expect(response.body).toEqual({
        statusCode: 409,
        code: 'PAYMENT_ALREADY_PENDING',
        message: 'A inscrição já tem um pagamento pendente.',
        details: [],
      });
      expect(gateway.createPixPayment).toHaveBeenCalledTimes(1);
      expect(await payments.countBy({ registrationId: registration.id })).toBe(
        1,
      );
    });

    it('answers 409 RESERVATION_EXPIRED for an overdue reservation', async () => {
      const registration = await createRegistration();
      await registrations.update(registration.id, {
        expiresAt: new Date(Date.now() - 1000),
      });

      const response = await pay(registration.id).expect(409);

      expect(response.body).toEqual({
        statusCode: 409,
        code: 'RESERVATION_EXPIRED',
        message: 'O prazo da reserva venceu.',
        details: [],
      });
      expect(gateway.createPixPayment).not.toHaveBeenCalled();
      expect(await payments.countBy({ registrationId: registration.id })).toBe(
        0,
      );
    });

    it('answers 409 REGISTRATION_NOT_PENDING for a cancelled registration', async () => {
      const registration = await createRegistration();
      // Ainda não há rota de cancelamento, então grava direto.
      await registrations.update(registration.id, {
        status: 'cancelled',
        cancelledAt: new Date(),
      });

      const response = await pay(registration.id).expect(409);

      expect(response.body).toEqual({
        statusCode: 409,
        code: 'REGISTRATION_NOT_PENDING',
        message: 'A inscrição não está pendente.',
        details: [],
      });
      expect(gateway.createPixPayment).not.toHaveBeenCalled();
    });

    it('answers 409 EVENT_ALREADY_STARTED', async () => {
      const registration = await createRegistration();
      // Pela API não dá para mover o evento para o passado, então grava direto.
      await events.update(registration.eventId, {
        startsAt: new Date(Date.now() - 60_000),
      });

      const response = await pay(registration.id).expect(409);

      expect(response.body).toEqual({
        statusCode: 409,
        code: 'EVENT_ALREADY_STARTED',
        message: 'O evento já começou.',
        details: [],
      });
      expect(gateway.createPixPayment).not.toHaveBeenCalled();
    });

    it('answers 502 and stores the payment as failed when the gateway fails', async () => {
      const registration = await createRegistration();
      gateway.createPixPayment.mockRejectedValueOnce(
        new GatewayError(
          'GATEWAY_ERROR',
          'Falha na comunicação com o gateway de pagamento.',
        ),
      );

      const response = await pay(registration.id).expect(502);

      expect(response.body).toEqual({
        statusCode: 502,
        code: 'GATEWAY_ERROR',
        message: 'Falha na comunicação com o gateway de pagamento.',
        details: [],
      });
      expect(
        await payments.findBy({ registrationId: registration.id }),
      ).toEqual([
        expect.objectContaining({
          status: 'failed',
          failureReason: 'GATEWAY_ERROR',
          gatewayPaymentId: null,
          pixCode: null,
        }),
      ]);
      expect(
        await registrations.findOneByOrFail({ id: registration.id }),
      ).toMatchObject({ status: 'pending' });
      // Regra 4: a tentativa com falha não impede uma nova.
      await pay(registration.id).expect(201);
    });

    it('answers 504 and stores GATEWAY_TIMEOUT when the gateway times out', async () => {
      const registration = await createRegistration();
      gateway.createPixPayment.mockRejectedValueOnce(
        new GatewayError(
          'GATEWAY_TIMEOUT',
          'O gateway de pagamento não respondeu a tempo.',
        ),
      );

      const response = await pay(registration.id).expect(504);

      expect(response.body).toEqual({
        statusCode: 504,
        code: 'GATEWAY_TIMEOUT',
        message: 'O gateway de pagamento não respondeu a tempo.',
        details: [],
      });
      expect(
        await payments.findBy({ registrationId: registration.id }),
      ).toEqual([
        expect.objectContaining({
          status: 'failed',
          failureReason: 'GATEWAY_TIMEOUT',
        }),
      ]);
    });

    // O gateway falso encerra o pagamento no meio da chamada, como faria um
    // cancelamento ou uma expiração concorrente.
    it('returns the stored payment when it is closed during the gateway call', async () => {
      const registration = await createRegistration();
      gateway.createPixPayment.mockImplementationOnce(
        async ({ reference }: { reference: string }) => {
          await payments.update(reference, { status: 'cancelled' });
          return {
            id: 'payments_closed',
            pixCode: 'SIMULATED_PIX_NOT_PAYABLE_payments_closed',
          };
        },
      );

      const response = await pay(registration.id).expect(201);

      const stored = await request(app.getHttpServer())
        .get(`/payments/${response.body.id}`)
        .expect(200);
      expect(response.body).toEqual(stored.body);
      expect(stored.body).toMatchObject({
        status: 'cancelled',
        gatewayPaymentId: 'payments_closed',
        pixCode: 'SIMULATED_PIX_NOT_PAYABLE_payments_closed',
      });
    });

    it('keeps the status set during a failed gateway call', async () => {
      const registration = await createRegistration();
      gateway.createPixPayment.mockImplementationOnce(
        async ({ reference }: { reference: string }) => {
          await payments.update(reference, { status: 'cancelled' });
          throw new GatewayError(
            'GATEWAY_ERROR',
            'Falha na comunicação com o gateway de pagamento.',
          );
        },
      );

      await pay(registration.id).expect(502);

      expect(
        await payments.findBy({ registrationId: registration.id }),
      ).toEqual([
        expect.objectContaining({ status: 'cancelled', failureReason: null }),
      ]);
    });

    it('creates a single payment for five concurrent requests', async () => {
      const registration = await createRegistration();
      // Abre cinco conexões antes. Sem isso, a primeira requisição termina
      // enquanto as outras ainda conectam ao banco, e a corrida nunca acontece.
      await Promise.all(
        [1, 2, 3, 4, 5].map(() => app.get(DataSource).query('SELECT 1')),
      );

      const responses = await Promise.all(
        [1, 2, 3, 4, 5].map(() => pay(registration.id)),
      );

      const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409, 409, 409, 409]);
      for (const response of responses.filter((r) => r.status === 409)) {
        expect(response.body.code).toBe('PAYMENT_ALREADY_PENDING');
      }
      expect(await payments.countBy({ registrationId: registration.id })).toBe(
        1,
      );
    });
  });

  describe('GET /payments/:id', () => {
    it('gets a payment by id', async () => {
      const registration = await createRegistration();
      const created = await pay(registration.id).expect(201);

      const response = await request(app.getHttpServer())
        .get(`/payments/${created.body.id}`)
        .expect(200);

      expect(response.body).toEqual(created.body);
    });

    it('answers 404 PAYMENT_NOT_FOUND', async () => {
      const response = await request(app.getHttpServer())
        .get(`/payments/${randomUUID()}`)
        .expect(404);

      expect(response.body).toEqual({
        statusCode: 404,
        code: 'PAYMENT_NOT_FOUND',
        message: 'Pagamento não encontrado.',
        details: [],
      });
    });

    it('answers 400 for a non-UUID id', async () => {
      const response = await request(app.getHttpServer())
        .get('/payments/abc')
        .expect(400);

      expect(response.body.code).toBe('VALIDATION_ERROR');
    });

    it('lists the payments in GET /registrations/:id', async () => {
      const registration = await createRegistration();
      gateway.createPixPayment.mockRejectedValueOnce(
        new GatewayError(
          'GATEWAY_ERROR',
          'Falha na comunicação com o gateway de pagamento.',
        ),
      );
      await pay(registration.id).expect(502);
      const second = await pay(registration.id).expect(201);

      const response = await request(app.getHttpServer())
        .get(`/registrations/${registration.id}`)
        .expect(200);

      // Em ordem de criação: a tentativa que falhou vem primeiro.
      expect(response.body.payments).toEqual([
        expect.objectContaining({
          registrationId: registration.id,
          status: 'failed',
          failureReason: 'GATEWAY_ERROR',
        }),
        second.body,
      ]);
    });
  });

  describe('POST /payments/:id/approve', () => {
    it('approves the payment and confirms the registration', async () => {
      const { registration, payment } = await createPayment();

      const response = await approve(payment.id).expect(200);

      expect(response.body).toEqual({
        ...payment,
        status: 'approved',
        paidAt: expect.any(String),
      });
      expect(gateway.approve).toHaveBeenCalledExactlyOnceWith(
        payment.gatewayPaymentId,
      );
      expect(
        await registrations.findOneByOrFail({ id: registration.id }),
      ).toMatchObject({
        status: 'confirmed',
        confirmedAt: new Date(response.body.paidAt),
      });
    });

    it('answers 409 PAYMENT_NOT_PENDING on a second approval', async () => {
      const { payment } = await createPayment();
      await approve(payment.id).expect(200);

      const response = await approve(payment.id).expect(409);

      expect(response.body).toEqual({
        statusCode: 409,
        code: 'PAYMENT_NOT_PENDING',
        message: 'O pagamento não está pendente.',
        details: [],
      });
      expect(gateway.approve).toHaveBeenCalledTimes(1);
    });

    it('answers 409 PAYMENT_NOT_PENDING for a payment without gateway id', async () => {
      const registration = await createRegistration();
      const payment = await insertPaymentWithoutGatewayId(registration.id);

      const response = await approve(payment.id).expect(409);

      expect(response.body).toEqual({
        statusCode: 409,
        code: 'PAYMENT_NOT_PENDING',
        message: 'O pagamento ainda não foi registrado no gateway.',
        details: [],
      });
      expect(gateway.approve).not.toHaveBeenCalled();
      expect(await payments.findOneByOrFail({ id: payment.id })).toMatchObject({
        status: 'pending',
      });
    });

    it('answers 409 RESERVATION_EXPIRED for an overdue reservation', async () => {
      const { registration, payment } = await createPayment();
      await registrations.update(registration.id, {
        expiresAt: new Date(Date.now() - 1000),
      });

      const response = await approve(payment.id).expect(409);

      expect(response.body).toEqual({
        statusCode: 409,
        code: 'RESERVATION_EXPIRED',
        message: 'O prazo da reserva venceu.',
        details: [],
      });
      expect(gateway.approve).not.toHaveBeenCalled();
      expect(await payments.findOneByOrFail({ id: payment.id })).toMatchObject({
        status: 'pending',
      });
    });

    it('changes nothing when the gateway fails', async () => {
      const { registration, payment } = await createPayment();
      gateway.approve.mockRejectedValueOnce(
        new GatewayError(
          'GATEWAY_ERROR',
          'Falha na comunicação com o gateway de pagamento.',
        ),
      );

      const response = await approve(payment.id).expect(502);

      expect(response.body).toEqual({
        statusCode: 502,
        code: 'GATEWAY_ERROR',
        message: 'Falha na comunicação com o gateway de pagamento.',
        details: [],
      });
      expect(await payments.findOneByOrFail({ id: payment.id })).toMatchObject({
        status: 'pending',
        paidAt: null,
      });
      expect(
        await registrations.findOneByOrFail({ id: registration.id }),
      ).toMatchObject({ status: 'pending', confirmedAt: null });
    });

    it('answers 404 PAYMENT_NOT_FOUND', async () => {
      const response = await approve(randomUUID()).expect(404);

      expect(response.body).toEqual({
        statusCode: 404,
        code: 'PAYMENT_NOT_FOUND',
        message: 'Pagamento não encontrado.',
        details: [],
      });
    });

    it('keeps the seat and the email of a confirmed registration', async () => {
      const { registration, payment } = await createPayment();
      await approve(payment.id).expect(200);
      // O prazo da reserva só vale para inscrição pendente.
      await registrations.update(registration.id, {
        expiresAt: new Date(Date.now() - 1000),
      });

      const event = await request(app.getHttpServer())
        .get(`/events/${registration.eventId}`)
        .expect(200);
      expect(event.body.availableSeats).toBe(eventBody.capacity - 1);

      const response = await request(app.getHttpServer())
        .post(`/events/${registration.eventId}/registrations`)
        .send({
          participantName: 'Ana Souza',
          participantEmail: 'ana@example.com',
        })
        .expect(409);
      expect(response.body.code).toBe('REGISTRATION_ALREADY_EXISTS');
    });
  });

  describe('POST /payments/:id/decline', () => {
    it('declines the payment and keeps the registration pending', async () => {
      const { registration, payment } = await createPayment();

      const response = await decline(payment.id).expect(200);

      expect(response.body).toEqual({ ...payment, status: 'declined' });
      expect(gateway.decline).toHaveBeenCalledExactlyOnceWith(
        payment.gatewayPaymentId,
      );
      expect(
        await registrations.findOneByOrFail({ id: registration.id }),
      ).toMatchObject({ status: 'pending', confirmedAt: null });
    });

    it('accepts a new payment after a decline', async () => {
      const { registration, payment } = await createPayment();
      await decline(payment.id).expect(200);

      await pay(registration.id).expect(201);
    });

    it('answers 409 PAYMENT_NOT_PENDING when declining an approved payment', async () => {
      const { payment } = await createPayment();
      await approve(payment.id).expect(200);

      const response = await decline(payment.id).expect(409);

      expect(response.body).toEqual({
        statusCode: 409,
        code: 'PAYMENT_NOT_PENDING',
        message: 'O pagamento não está pendente.',
        details: [],
      });
      expect(gateway.decline).not.toHaveBeenCalled();
      expect(await payments.findOneByOrFail({ id: payment.id })).toMatchObject({
        status: 'approved',
      });
    });

    it('answers 409 RESERVATION_EXPIRED when declining on an overdue reservation', async () => {
      const { registration, payment } = await createPayment();
      await registrations.update(registration.id, {
        expiresAt: new Date(Date.now() - 1000),
      });

      const response = await decline(payment.id).expect(409);

      expect(response.body).toEqual({
        statusCode: 409,
        code: 'RESERVATION_EXPIRED',
        message: 'O prazo da reserva venceu.',
        details: [],
      });
      expect(gateway.decline).not.toHaveBeenCalled();
      expect(await payments.findOneByOrFail({ id: payment.id })).toMatchObject({
        status: 'pending',
      });
    });

    it('changes nothing when the gateway fails on decline', async () => {
      const { payment } = await createPayment();
      gateway.decline.mockRejectedValueOnce(
        new GatewayError(
          'GATEWAY_ERROR',
          'Falha na comunicação com o gateway de pagamento.',
        ),
      );

      const response = await decline(payment.id).expect(502);

      expect(response.body).toEqual({
        statusCode: 502,
        code: 'GATEWAY_ERROR',
        message: 'Falha na comunicação com o gateway de pagamento.',
        details: [],
      });
      expect(await payments.findOneByOrFail({ id: payment.id })).toMatchObject({
        status: 'pending',
      });
    });

    it('declines a payment without gateway id without calling the gateway', async () => {
      const registration = await createRegistration();
      const payment = await insertPaymentWithoutGatewayId(registration.id);

      await decline(payment.id).expect(200);

      expect(gateway.decline).not.toHaveBeenCalled();
      expect(await payments.findOneByOrFail({ id: payment.id })).toMatchObject({
        status: 'declined',
      });
    });

    it('lets only one of approve and decline win when sent together', async () => {
      const { registration, payment } = await createPayment();
      // Abre as conexões antes, pelo mesmo motivo do teste de cinco pedidos
      // simultâneos na criação.
      await Promise.all(
        [1, 2, 3, 4].map(() => app.get(DataSource).query('SELECT 1')),
      );

      const responses = await Promise.all([
        approve(payment.id),
        decline(payment.id),
      ]);

      const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);
      const winner = responses.find((r) => r.status === 200)!;
      const loser = responses.find((r) => r.status === 409)!;
      expect(loser.body.code).toBe('PAYMENT_NOT_PENDING');
      // Só o vencedor chamou o gateway, e o que ficou gravado é o resultado dele.
      expect(
        gateway.approve.mock.calls.length + gateway.decline.mock.calls.length,
      ).toBe(1);
      const stored = await payments.findOneByOrFail({ id: payment.id });
      expect(stored.status).toBe(winner.body.status);
      expect(
        await registrations.findOneByOrFail({ id: registration.id }),
      ).toMatchObject({
        status: stored.status === 'approved' ? 'confirmed' : 'pending',
      });
    });
  });
});
