import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { Repository } from 'typeorm';
import { Event } from './../src/events/entities/event.entity.js';
import { createTestApp } from './helpers/create-test-app.js';

const eventBody = {
  name: 'Workshop de autenticação',
  startsAt: '2099-01-15T19:00:00.000Z',
  capacity: 5,
  priceCents: 4990,
};

describe('API keys (e2e)', () => {
  let app: INestApplication<App>;
  let events: Repository<Event>;
  let adminKey: string;
  let clientKey: string;
  const createdEventIds: string[] = [];

  beforeAll(async () => {
    ({ app } = await createTestApp([], { withAuth: true }));
    events = app.get(getRepositoryToken(Event));
    const config = app.get(ConfigService);
    adminKey = config.getOrThrow('ADMIN_API_KEY');
    clientKey = config.getOrThrow('CLIENT_API_KEY');
  });

  afterAll(async () => {
    if (createdEventIds.length > 0) await events.delete(createdEventIds);
    await app.close();
  });

  it('rejects a request without the X-API-Key header with 401', async () => {
    const res = await request(app.getHttpServer()).get('/events').expect(401);

    expect(res.body).toEqual({
      statusCode: 401,
      code: 'INVALID_API_KEY',
      message: 'Chave de acesso ausente ou inválida.',
      details: [],
    });
  });

  it('rejects an unknown key with 401', async () => {
    const res = await request(app.getHttpServer())
      .get('/events')
      .set('X-API-Key', 'not-a-real-key')
      .expect(401);

    expect(res.body.code).toBe('INVALID_API_KEY');
  });

  it('lets the client key read', async () => {
    await request(app.getHttpServer())
      .get('/events')
      .set('X-API-Key', clientKey)
      .expect(200);
  });

  it('forbids the client key from creating an event', async () => {
    const res = await request(app.getHttpServer())
      .post('/events')
      .set('X-API-Key', clientKey)
      .send(eventBody)
      .expect(403);

    expect(res.body).toEqual({
      statusCode: 403,
      code: 'ADMIN_KEY_REQUIRED',
      message: 'Esta rota exige a chave de administrador.',
      details: [],
    });
  });

  it('lets the admin key create an event', async () => {
    const res = await request(app.getHttpServer())
      .post('/events')
      .set('X-API-Key', adminKey)
      .send(eventBody)
      .expect(201);
    createdEventIds.push(res.body.id);
  });

  it.each(['approve', 'decline'])(
    'forbids the client key from calling %s, before looking up the payment',
    async (action) => {
      const res = await request(app.getHttpServer())
        .post(`/payments/${randomUUID()}/${action}`)
        .set('X-API-Key', clientKey)
        .expect(403);

      expect(res.body.code).toBe('ADMIN_KEY_REQUIRED');
    },
  );

  it('forbids the client key from listing the payment history', async () => {
    const res = await request(app.getHttpServer())
      .get('/payments')
      .set('X-API-Key', clientKey)
      .expect(403);

    expect(res.body.code).toBe('ADMIN_KEY_REQUIRED');
  });

  it('lets the admin key list the payment history', async () => {
    await request(app.getHttpServer())
      .get('/payments')
      .set('X-API-Key', adminKey)
      .expect(200);
  });

  it('lets the admin key reach approve, which then answers 404', async () => {
    const res = await request(app.getHttpServer())
      .post(`/payments/${randomUUID()}/approve`)
      .set('X-API-Key', adminKey)
      .expect(404);

    expect(res.body.code).toBe('PAYMENT_NOT_FOUND');
  });

  it('lets the client key use the participant routes', async () => {
    // A inscrição não existe: o 404 prova que o guard deixou passar.
    await request(app.getHttpServer())
      .post(`/registrations/${randomUUID()}/payments`)
      .set('X-API-Key', clientKey)
      .expect(404);
  });
});
