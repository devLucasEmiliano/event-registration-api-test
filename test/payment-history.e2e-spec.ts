import { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { In, Repository } from 'typeorm';
import { Event } from './../src/events/entities/event.entity.js';
import { Payment } from './../src/payments/entities/payment.entity.js';
import { Registration } from './../src/registrations/entities/registration.entity.js';
import { createTestApp } from './helpers/create-test-app.js';

describe('GET /payments (e2e)', () => {
  let app: INestApplication<App>;
  let events: Repository<Event>;
  let registrations: Repository<Registration>;
  let payments: Repository<Payment>;
  let eventId: string;
  let registrationId: string;
  let declinedId: string;
  let pendingId: string;

  function list(query: Record<string, string | number>) {
    return request(app.getHttpServer()).get('/payments').query(query);
  }

  // Um evento só deste arquivo, com uma inscrição e dois pagamentos: o
  // primeiro recusado e o segundo pendente. Os filtros usam o eventId para
  // não enxergar linhas de outros testes.
  beforeAll(async () => {
    ({ app } = await createTestApp());
    events = app.get(getRepositoryToken(Event));
    registrations = app.get(getRepositoryToken(Registration));
    payments = app.get(getRepositoryToken(Payment));

    const server = app.getHttpServer();
    const event = await request(server)
      .post('/events')
      .send({
        name: 'Workshop de histórico',
        startsAt: '2099-01-15T19:00:00.000Z',
        capacity: 5,
        priceCents: 4990,
      })
      .expect(201);
    eventId = event.body.id;
    const registration = await request(server)
      .post(`/events/${eventId}/registrations`)
      .send({
        participantName: 'Ana Souza',
        participantEmail: 'ana@example.com',
      })
      .expect(201);
    registrationId = registration.body.id;

    const first = await request(server)
      .post(`/registrations/${registrationId}/payments`)
      .expect(201);
    declinedId = first.body.id;
    await request(server).post(`/payments/${declinedId}/decline`).expect(200);
    const second = await request(server)
      .post(`/registrations/${registrationId}/payments`)
      .expect(201);
    pendingId = second.body.id;
  });

  afterAll(async () => {
    await payments.delete({ registrationId: In([registrationId]) });
    await registrations.delete(registrationId);
    await events.delete(eventId);
    await app.close();
  });

  it('lists the event payments newest first, with the total', async () => {
    const res = await list({ eventId }).expect(200);

    expect(res.body.total).toBe(2);
    expect(res.body.limit).toBe(20);
    expect(res.body.offset).toBe(0);
    expect(res.body.items.map((p: { id: string }) => p.id)).toEqual([
      pendingId,
      declinedId,
    ]);
    expect(res.body.items[0]).toMatchObject({
      registrationId,
      amountCents: 4990,
      status: 'pending',
    });
  });

  it('filters by status and by registration', async () => {
    const declined = await list({ eventId, status: 'declined' }).expect(200);
    expect(declined.body.total).toBe(1);
    expect(declined.body.items[0].id).toBe(declinedId);

    const byRegistration = await list({ registrationId }).expect(200);
    expect(byRegistration.body.total).toBe(2);
  });

  it('filters by creation period', async () => {
    const future = await list({
      eventId,
      createdFrom: '2098-01-01T00:00:00Z',
    }).expect(200);
    expect(future.body).toMatchObject({ total: 0, items: [] });

    const past = await list({
      eventId,
      createdTo: '2000-01-01T00:00:00Z',
    }).expect(200);
    expect(past.body.total).toBe(0);
  });

  it('paginates with limit and offset, keeping the full total', async () => {
    const res = await list({ eventId, limit: 1, offset: 1 }).expect(200);

    expect(res.body.total).toBe(2);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].id).toBe(declinedId);
  });

  it.each([
    ['an unknown status', { status: 'paid' }, 'status'],
    ['a limit above 100', { limit: 101 }, 'limit'],
    ['a negative offset', { offset: -1 }, 'offset'],
    ['an eventId that is not a UUID', { eventId: '123' }, 'eventId'],
    ['an invalid date', { createdFrom: 'yesterday' }, 'createdFrom'],
  ])('rejects %s with 400', async (_, query, field) => {
    const res = await list(query).expect(400);

    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.details.map((d: { field: string }) => d.field)).toContain(
      field,
    );
  });

  it('rejects an undeclared query parameter with 400', async () => {
    const res = await list({ page: 2 }).expect(400);

    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});
