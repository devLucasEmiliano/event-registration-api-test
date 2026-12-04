import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { App } from 'supertest/types.js';
import type { Mock } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { GatewayClient } from '../../src/gateway/gateway.client.js';

// Sobe a aplicação com um gateway falso: os testes nunca chamam o staging.
// Toda chamada dá certo por padrão. Um teste troca o retorno com
// mockRejectedValueOnce, e vi.resetAllMocks() devolve o padrão, porque a
// implementação padrão é a passada para vi.fn.
export async function createTestApp(): Promise<{
  app: INestApplication<App>;
  gateway: Record<keyof GatewayClient, Mock>;
}> {
  const gateway: Record<keyof GatewayClient, Mock> = {
    createPixPayment: vi.fn(() => {
      const id = `payments_test_${randomUUID()}`;
      return Promise.resolve({
        id,
        pixCode: `SIMULATED_PIX_NOT_PAYABLE_${id}`,
      });
    }),
    approve: vi.fn(() => Promise.resolve()),
    decline: vi.fn(() => Promise.resolve()),
    cancel: vi.fn(() => Promise.resolve()),
    refund: vi.fn(() => Promise.resolve()),
    expire: vi.fn(() => Promise.resolve()),
  };

  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(GatewayClient)
    .useValue(gateway)
    .compile();

  const app = moduleFixture.createNestApplication<INestApplication<App>>();
  await app.init();
  return { app, gateway };
}
