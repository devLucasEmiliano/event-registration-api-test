import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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

describe('Registrations (e2e)', () => {
  let app: INestApplication<App>;
  let gateway: Record<keyof GatewayClient, Mock>;
  let events: Repository<Event>;
  let registrations: Repository<Registration>;
  let payments: Repository<Payment>;
  // Os testes usam o banco local, então apagam o que criaram.
  const createdEventIds: string[] = [];

  async function createEvent(overrides: Partial<typeof eventBody> = {}) {
    const response = await request(app.getHttpServer())
      .post('/events')
      .send({ ...eventBody, ...overrides })
      .expect(201);
    createdEventIds.push(response.body.id);
    return response.body as { id: string };
  }

  function register(
    eventId: string,
    participantEmail: string,
    participantName = 'Ana Souza',
  ) {
    return request(app.getHttpServer())
      .post(`/events/${eventId}/registrations`)
      .send({ participantName, participantEmail });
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
    if (createdEventIds.length > 0) {
      // As chaves estrangeiras são RESTRICT: pagamentos, inscrições, eventos.
      const registrationIds = (
        await registrations.findBy({ eventId: In(createdEventIds) })
      ).map((registration) => registration.id);
      if (registrationIds.length > 0) {
        await payments.delete({ registrationId: In(registrationIds) });
      }
      await registrations.delete({ eventId: In(createdEventIds) });
      await events.delete(createdEventIds);
    }
    await app.close();
  });

  it('creates a pending registration with the event price and a deadline', async () => {
    const event = await createEvent();
    const ttlMs =
      app.get(ConfigService).getOrThrow<number>('RESERVATION_TTL_MINUTES') *
      60_000;

    const before = Date.now();
    const response = await register(event.id, 'ana@example.com').expect(201);
    const after = Date.now();

    expect(response.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      eventId: event.id,
      participantName: 'Ana Souza',
      participantEmail: 'ana@example.com',
      priceCents: 4990,
      status: 'pending',
      expiresAt: expect.any(String),
      confirmedAt: null,
      cancelledAt: null,
      payments: [],
    });
    const expiresAt = new Date(response.body.expiresAt).getTime();
    expect(expiresAt).toBeGreaterThanOrEqual(before + ttlMs);
    expect(expiresAt).toBeLessThanOrEqual(after + ttlMs);
  });

  it('stores the email in lowercase', async () => {
    const event = await createEvent();

    const response = await register(event.id, ' Ana@Example.COM ').expect(201);

    expect(response.body.participantEmail).toBe('ana@example.com');
  });

  it.each([
    ['participantEmail', 'not-an-email'],
    ['participantName', '   '],
  ])('answers 400 when %s is %j', async (field, value) => {
    const event = await createEvent();

    const response = await request(app.getHttpServer())
      .post(`/events/${event.id}/registrations`)
      .send({
        participantName: 'Ana Souza',
        participantEmail: 'ana@example.com',
        [field]: value,
      })
      .expect(400);

    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(
      response.body.details.map((d: { field: string }) => d.field),
    ).toEqual([field]);
  });

  it('answers 400 for an event id that is not a UUID', async () => {
    const response = await register('abc', 'ana@example.com').expect(400);

    expect(response.body.code).toBe('VALIDATION_ERROR');
  });

  it('answers 404 EVENT_NOT_FOUND for an unknown event', async () => {
    const response = await register(randomUUID(), 'ana@example.com').expect(
      404,
    );

    expect(response.body).toEqual({
      statusCode: 404,
      code: 'EVENT_NOT_FOUND',
      message: 'Evento não encontrado.',
      details: [],
    });
  });

  it('answers 409 EVENT_SOLD_OUT when the event is full', async () => {
    const event = await createEvent({ capacity: 1 });
    await register(event.id, 'first@example.com').expect(201);

    const response = await register(event.id, 'second@example.com').expect(409);

    expect(response.body).toEqual({
      statusCode: 409,
      code: 'EVENT_SOLD_OUT',
      message: 'Não há vagas disponíveis para este evento.',
      details: [],
    });
  });

  it('answers 409 REGISTRATION_ALREADY_EXISTS for the same email', async () => {
    const event = await createEvent();
    await register(event.id, 'bia@example.com').expect(201);

    const response = await register(event.id, 'BIA@example.com').expect(409);

    expect(response.body).toEqual({
      statusCode: 409,
      code: 'REGISTRATION_ALREADY_EXISTS',
      message: 'Este e-mail já tem uma inscrição ativa neste evento.',
      details: [],
    });
  });

  it('answers 409 EVENT_ALREADY_STARTED', async () => {
    // Pela API não dá para criar evento no passado, então grava direto.
    const event = await events.save(
      events.create({
        ...eventBody,
        startsAt: new Date(Date.now() - 60_000),
      }),
    );
    createdEventIds.push(event.id);

    const response = await register(event.id, 'ana@example.com').expect(409);

    expect(response.body).toEqual({
      statusCode: 409,
      code: 'EVENT_ALREADY_STARTED',
      message: 'O evento já começou.',
      details: [],
    });
  });

  it('frees the seat and the email when a reservation is overdue', async () => {
    const event = await createEvent({ capacity: 1 });
    const first = await register(event.id, 'carla@example.com').expect(201);
    await registrations.update(first.body.id, {
      expiresAt: new Date(Date.now() - 1000),
    });

    await register(event.id, 'carla@example.com').expect(201);
  });

  it('gets a registration by id', async () => {
    const event = await createEvent();
    const created = await register(event.id, 'ana@example.com').expect(201);

    const response = await request(app.getHttpServer())
      .get(`/registrations/${created.body.id}`)
      .expect(200);

    expect(response.body).toEqual(created.body);
  });

  it('answers 404 REGISTRATION_NOT_FOUND for an unknown id', async () => {
    const response = await request(app.getHttpServer())
      .get(`/registrations/${randomUUID()}`)
      .expect(404);

    expect(response.body).toEqual({
      statusCode: 404,
      code: 'REGISTRATION_NOT_FOUND',
      message: 'Inscrição não encontrada.',
      details: [],
    });
  });

  it('answers 400 for a registration id that is not a UUID', async () => {
    const response = await request(app.getHttpServer())
      .get('/registrations/abc')
      .expect(400);

    expect(response.body.code).toBe('VALIDATION_ERROR');
  });

  it('gives the last seat to one of five concurrent requests', async () => {
    const event = await createEvent({ capacity: 1 });
    // Abre cinco conexões antes. Sem isso, a primeira requisição termina
    // enquanto as outras ainda conectam ao banco, e a corrida nunca acontece.
    await Promise.all(
      [1, 2, 3, 4, 5].map(() => app.get(DataSource).query('SELECT 1')),
    );

    const responses = await Promise.all(
      [1, 2, 3, 4, 5].map((n) => register(event.id, `buyer${n}@example.com`)),
    );

    const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    for (const response of responses.filter((r) => r.status === 409)) {
      expect(response.body.code).toBe('EVENT_SOLD_OUT');
    }
    expect(await registrations.countBy({ eventId: event.id })).toBe(1);
  });

  describe('POST /registrations/:id/cancel', () => {
    const gatewayError = new GatewayError(
      'GATEWAY_ERROR',
      'Falha na comunicação com o gateway de pagamento.',
    );

    function cancel(id: string) {
      return request(app.getHttpServer()).post(`/registrations/${id}/cancel`);
    }

    function getRegistration(id: string) {
      return request(app.getHttpServer())
        .get(`/registrations/${id}`)
        .expect(200);
    }

    function approve(paymentId: string) {
      return request(app.getHttpServer()).post(
        `/payments/${paymentId}/approve`,
      );
    }

    // Inscrição nova com um pagamento pendente já registrado no gateway.
    async function createWithPayment(
      overrides: Partial<typeof eventBody> = {},
    ) {
      const event = await createEvent(overrides);
      const registration = await register(event.id, 'ana@example.com').expect(
        201,
      );
      const payment = await request(app.getHttpServer())
        .post(`/registrations/${registration.body.id}/payments`)
        .expect(201);
      return {
        event,
        registrationId: registration.body.id as string,
        payment: payment.body as { id: string; gatewayPaymentId: string },
      };
    }

    async function createConfirmed(overrides: Partial<typeof eventBody> = {}) {
      const created = await createWithPayment(overrides);
      await approve(created.payment.id).expect(200);
      return created;
    }

    async function availableSeats(eventId: string) {
      const response = await request(app.getHttpServer())
        .get(`/events/${eventId}`)
        .expect(200);
      return response.body.availableSeats as number;
    }

    it('cancels a pending registration without payment and frees the seat', async () => {
      const event = await createEvent({ capacity: 1 });
      const created = await register(event.id, 'ana@example.com').expect(201);

      const response = await cancel(created.body.id).expect(200);

      expect(response.body).toEqual({
        ...created.body,
        status: 'cancelled',
        cancelledAt: expect.any(String),
      });
      expect(gateway.cancel).not.toHaveBeenCalled();
      expect(await availableSeats(event.id)).toBe(1);
    });

    it('cancels the pending payment together with the registration', async () => {
      const { registrationId, payment } = await createWithPayment();
      const before = await getRegistration(registrationId);

      const response = await cancel(registrationId).expect(200);

      expect(response.body).toEqual({
        ...before.body,
        status: 'cancelled',
        cancelledAt: expect.any(String),
        payments: [{ ...before.body.payments[0], status: 'cancelled' }],
      });
      expect(gateway.cancel).toHaveBeenCalledExactlyOnceWith(
        payment.gatewayPaymentId,
      );
    });

    it('cancels locally a pending payment that has no gateway id', async () => {
      const event = await createEvent();
      const created = await register(event.id, 'ana@example.com').expect(201);
      // Pagamento cuja criação no gateway ainda não terminou.
      const payment = await payments.save(
        payments.create({
          registrationId: created.body.id,
          amountCents: 4990,
          status: 'pending',
          gatewayPaymentId: null,
        }),
      );

      const response = await cancel(created.body.id).expect(200);

      expect(response.body.payments).toEqual([
        expect.objectContaining({ id: payment.id, status: 'cancelled' }),
      ]);
      expect(gateway.cancel).not.toHaveBeenCalled();
    });

    it('refunds the approved payment when cancelling more than 24h before', async () => {
      const { event, registrationId, payment } = await createConfirmed({
        capacity: 1,
      });

      const response = await cancel(registrationId).expect(200);

      expect(response.body).toMatchObject({
        status: 'cancelled',
        cancelledAt: expect.any(String),
        payments: [
          {
            id: payment.id,
            status: 'refunded',
            refundedAt: response.body.cancelledAt,
          },
        ],
      });
      expect(gateway.refund).toHaveBeenCalledExactlyOnceWith(
        payment.gatewayPaymentId,
      );
      expect(gateway.cancel).not.toHaveBeenCalled();
      expect(await availableSeats(event.id)).toBe(1);
    });

    it('answers 409 CANCELLATION_DEADLINE_PASSED less than 24h before', async () => {
      const { registrationId } = await createConfirmed({
        startsAt: new Date(Date.now() + 23 * 60 * 60_000).toISOString(),
      });
      const before = await getRegistration(registrationId);

      const response = await cancel(registrationId).expect(409);

      expect(response.body).toEqual({
        statusCode: 409,
        code: 'CANCELLATION_DEADLINE_PASSED',
        message: 'O cancelamento só é permitido até 24 horas antes do evento.',
        details: [],
      });
      expect(gateway.refund).not.toHaveBeenCalled();
      expect((await getRegistration(registrationId)).body).toEqual(before.body);
    });

    it.each(['cancelled', 'expired'] as const)(
      'answers 409 REGISTRATION_NOT_PENDING from %s',
      async (status) => {
        const { registrationId } = await createWithPayment();
        await registrations.update(registrationId, { status });

        const response = await cancel(registrationId).expect(409);

        expect(response.body).toEqual({
          statusCode: 409,
          code: 'REGISTRATION_NOT_PENDING',
          message: 'A inscrição já foi cancelada ou expirou.',
          details: [],
        });
        expect(gateway.cancel).not.toHaveBeenCalled();
      },
    );

    it('changes nothing when the refund fails at the gateway', async () => {
      const { registrationId } = await createConfirmed();
      const before = await getRegistration(registrationId);
      gateway.refund.mockRejectedValueOnce(gatewayError);

      const response = await cancel(registrationId).expect(502);

      expect(response.body).toEqual({
        statusCode: 502,
        code: 'GATEWAY_ERROR',
        message: 'Falha na comunicação com o gateway de pagamento.',
        details: [],
      });
      expect((await getRegistration(registrationId)).body).toEqual(before.body);
      expect(before.body).toMatchObject({
        status: 'confirmed',
        payments: [{ status: 'approved' }],
      });
    });

    it('changes nothing when the gateway fails cancelling a pending payment', async () => {
      const { registrationId } = await createWithPayment();
      const before = await getRegistration(registrationId);
      gateway.cancel.mockRejectedValueOnce(gatewayError);

      await cancel(registrationId).expect(502);

      expect((await getRegistration(registrationId)).body).toEqual(before.body);
      expect(before.body).toMatchObject({
        status: 'pending',
        payments: [{ status: 'pending' }],
      });
    });

    it('lets the same email register again after a cancellation', async () => {
      const event = await createEvent();
      const created = await register(event.id, 'ana@example.com').expect(201);
      await cancel(created.body.id).expect(200);

      await register(event.id, 'ana@example.com').expect(201);
    });

    it('answers 404 REGISTRATION_NOT_FOUND', async () => {
      const response = await cancel(randomUUID()).expect(404);

      expect(response.body).toEqual({
        statusCode: 404,
        code: 'REGISTRATION_NOT_FOUND',
        message: 'Inscrição não encontrada.',
        details: [],
      });
    });

    it('answers 400 for a registration id that is not a UUID', async () => {
      const response = await cancel('abc').expect(400);

      expect(response.body.code).toBe('VALIDATION_ERROR');
    });

    it('keeps a consistent state when cancel and approve run together', async () => {
      const { registrationId, payment } = await createWithPayment();
      // Abre as conexões antes, pelo mesmo motivo do teste de cinco pedidos
      // simultâneos acima.
      await Promise.all(
        [1, 2, 3, 4].map(() => app.get(DataSource).query('SELECT 1')),
      );

      const [cancelled, approved] = await Promise.all([
        cancel(registrationId),
        approve(payment.id),
      ]);

      expect(cancelled.status).toBe(200);
      expect(
        await registrations.findOneByOrFail({ id: registrationId }),
      ).toMatchObject({ status: 'cancelled' });
      const stored = await payments.findOneByOrFail({ id: payment.id });
      // Ou o cancelamento vence e a aprovação recebe 409, ou a aprovação vence
      // e o cancelamento reembolsa. Qualquer outra combinação é inconsistente.
      expect([
        {
          approve: 409,
          payment: 'cancelled',
          calls: { approve: 0, cancel: 1, refund: 0 },
        },
        {
          approve: 200,
          payment: 'refunded',
          calls: { approve: 1, cancel: 0, refund: 1 },
        },
      ]).toContainEqual({
        approve: approved.status,
        payment: stored.status,
        calls: {
          approve: gateway.approve.mock.calls.length,
          cancel: gateway.cancel.mock.calls.length,
          refund: gateway.refund.mock.calls.length,
        },
      });
    });
  });
});
