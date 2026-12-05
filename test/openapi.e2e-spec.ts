import { INestApplication } from '@nestjs/common';
import type { OpenAPIObject } from '@nestjs/swagger';
import { createOpenApiDocument } from '../src/openapi.js';
import { createTestApp } from './helpers/create-test-app.js';

// Rotas e códigos de resposta que o Swagger precisa documentar.
// Toda rota pede a chave (401); as rotas só de admin também têm o 403.
const expected: Record<string, number[]> = {
  'post /events': [201, 400, 401, 403],
  'get /events': [200, 401],
  'get /events/{id}': [200, 400, 401, 404],
  'post /events/{eventId}/registrations': [201, 400, 401, 404, 409],
  'get /registrations/{id}': [200, 400, 401, 404],
  'post /registrations/{id}/cancel': [200, 400, 401, 404, 409, 502, 504],
  'post /registrations/{id}/payments': [201, 400, 401, 404, 409, 502, 504],
  'get /payments': [200, 400, 401, 403],
  'get /payments/{id}': [200, 400, 401, 404],
  'post /payments/{id}/approve': [200, 400, 401, 403, 404, 409, 502, 504],
  'post /payments/{id}/decline': [200, 400, 401, 403, 404, 409, 502, 504],
};

const methods = ['get', 'post', 'put', 'patch', 'delete'] as const;

describe('OpenAPI document (e2e)', () => {
  let app: INestApplication;
  let document: OpenAPIObject;
  let operations: Map<string, any>;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    document = createOpenApiDocument(app);
    operations = new Map();
    for (const [path, item] of Object.entries(document.paths)) {
      for (const method of methods) {
        if (item[method]) operations.set(`${method} ${path}`, item[method]);
      }
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it('documents exactly the expected routes', () => {
    expect([...operations.keys()].sort()).toEqual(Object.keys(expected).sort());
  });

  it('gives every operation a summary and a known tag', () => {
    for (const [route, operation] of operations) {
      expect(operation.summary, route).toBeTruthy();
      expect(['Events', 'Registrations', 'Payments'], route).toContain(
        operation.tags?.[0],
      );
    }
  });

  it('requires the X-API-Key header on every operation', () => {
    expect(document.components?.securitySchemes?.['api-key']).toMatchObject({
      type: 'apiKey',
      in: 'header',
      name: 'X-API-Key',
    });
    for (const [route, operation] of operations) {
      expect(operation.security, route).toEqual([{ 'api-key': [] }]);
    }
  });

  it('documents exactly the expected response codes', () => {
    for (const [route, operation] of operations) {
      const codes = Object.keys(operation.responses)
        .map(Number)
        .sort((a, b) => a - b);
      expect(codes, route).toEqual(expected[route]);
    }
  });

  it('gives every error response an example', () => {
    for (const [route, operation] of operations) {
      for (const [code, response] of Object.entries<any>(operation.responses)) {
        if (Number(code) < 400) continue;
        const content = response.content?.['application/json'];
        expect(
          content?.example ?? content?.examples,
          `${route} ${code}`,
        ).toBeDefined();
      }
    }
  });
});
