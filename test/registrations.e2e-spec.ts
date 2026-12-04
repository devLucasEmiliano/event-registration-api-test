import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource, In, Repository } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { Event } from './../src/events/entities/event.entity.js';
import { Registration } from './../src/registrations/entities/registration.entity.js';

const eventBody = {
  name: 'Workshop de NestJS',
  startsAt: '2099-01-15T19:00:00.000Z',
  capacity: 30,
  priceCents: 4990,
};

describe('Registrations (e2e)', () => {
  let app: INestApplication<App>;
  let events: Repository<Event>;
  let registrations: Repository<Registration>;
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
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    events = app.get(getRepositoryToken(Event));
    registrations = app.get(getRepositoryToken(Registration));
  });

  afterAll(async () => {
    if (createdEventIds.length > 0) {
      // A chave estrangeira é RESTRICT: inscrições saem antes dos eventos.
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
});
