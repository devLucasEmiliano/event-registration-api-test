import { Body, Controller, Get, INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsEmail } from 'class-validator';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { DomainError } from './../src/common/errors/domain.error.js';

class SampleDto {
  @IsEmail()
  email: string;
}

@Controller('sample')
class SampleController {
  @Post()
  create(@Body() body: SampleDto) {
    return body;
  }

  @Get('boom')
  boom() {
    throw new Error('secret database detail');
  }

  @Get('sold-out')
  soldOut() {
    throw new DomainError(
      'EVENT_SOLD_OUT',
      'Não há vagas disponíveis para este evento.',
    );
  }
}

describe('Error format (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [SampleController],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 400 with the failing fields for an invalid body', async () => {
    const response = await request(app.getHttpServer())
      .post('/sample')
      .send({ email: 'not-an-email' })
      .expect(400);

    expect(response.body).toEqual({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Dados inválidos.',
      details: [{ field: 'email', messages: ['email must be an email'] }],
    });
  });

  it('answers 400 for a field the DTO does not declare', async () => {
    const response = await request(app.getHttpServer())
      .post('/sample')
      .send({ email: 'ana@example.com', role: 'admin' })
      .expect(400);

    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.details[0].field).toBe('role');
  });

  it('answers 404 in the same format for an unknown route', async () => {
    const response = await request(app.getHttpServer())
      .get('/does-not-exist')
      .expect(404);

    expect(response.body).toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
      details: [],
    });
  });

  it('answers 500 without leaking the internal error', async () => {
    const response = await request(app.getHttpServer())
      .get('/sample/boom')
      .expect(500);

    expect(response.body.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(response.body)).not.toContain('secret');
  });

  it('answers a DomainError with its mapped status and the standard body', async () => {
    const response = await request(app.getHttpServer())
      .get('/sample/sold-out')
      .expect(409);

    expect(response.body).toEqual({
      statusCode: 409,
      code: 'EVENT_SOLD_OUT',
      message: 'Não há vagas disponíveis para este evento.',
      details: [],
    });
  });
});
