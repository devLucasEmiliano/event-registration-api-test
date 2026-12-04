import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { Repository } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { Event } from './../src/events/entities/event.entity.js';

const validBody = {
  name: 'Workshop de NestJS',
  startsAt: '2099-01-15T19:00:00.000Z',
  capacity: 30,
  priceCents: 15000,
};

describe('Events (e2e)', () => {
  let app: INestApplication<App>;
  let events: Repository<Event>;
  // Os testes usam o banco local, então apagam o que criaram.
  const createdIds: string[] = [];

  async function createEvent(overrides: Partial<typeof validBody> = {}) {
    const response = await request(app.getHttpServer())
      .post('/events')
      .send({ ...validBody, ...overrides })
      .expect(201);
    createdIds.push(response.body.id);
    return response.body;
  }

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    events = app.get(getRepositoryToken(Event));
  });

  afterAll(async () => {
    if (createdIds.length > 0) {
      await events.delete(createdIds);
    }
    await app.close();
  });

  it('creates an event and answers 201 with the contract fields only', async () => {
    const body = await createEvent();

    expect(body).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      ...validBody,
    });
  });

  it('trims the name before saving', async () => {
    const body = await createEvent({ name: '  Encontro de Devs  ' });

    expect(body.name).toBe('Encontro de Devs');
  });

  it.each([
    ['name', '   '],
    ['name', 'a'.repeat(256)],
    ['startsAt', '2020-01-01T00:00:00.000Z'],
    ['startsAt', 'not-a-date'],
    ['capacity', 0],
    ['capacity', '30'],
    ['priceCents', 0],
    ['priceCents', 10.5],
    ['priceCents', 2147483648],
  ])('answers 400 when %s is %j', async (field, value) => {
    const response = await request(app.getHttpServer())
      .post('/events')
      .send({ ...validBody, [field]: value })
      .expect(400);

    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(
      response.body.details.map((d: { field: string }) => d.field),
    ).toEqual([field]);
  });

  it('answers 400 when a required field is missing', async () => {
    const response = await request(app.getHttpServer())
      .post('/events')
      .send({ name: validBody.name })
      .expect(400);

    expect(
      response.body.details.map((d: { field: string }) => d.field).sort(),
    ).toEqual(['capacity', 'priceCents', 'startsAt']);
  });
});
