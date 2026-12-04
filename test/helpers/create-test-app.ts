import { randomUUID } from 'node:crypto';
import { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { App } from 'supertest/types.js';
import type { Mock } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { GatewayClient } from '../../src/gateway/gateway.client.js';
import { RegistrationExpirationJob } from '../../src/registrations/registration-expiration.job.js';

// Sobe a aplicação com um gateway falso: os testes nunca chamam o staging.
// Toda chamada dá certo por padrão. Um teste troca o retorno com
// mockRejectedValueOnce, e o mockReset do vitest.config.e2e.ts devolve o
// padrão antes de cada teste, porque a implementação padrão é a passada para
// vi.fn. A tarefa agendada fica de fora, para não rodar no meio de um teste.
export async function createTestApp(controllers: Type[] = []): Promise<{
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
    controllers,
  })
    .overrideProvider(GatewayClient)
    .useValue(gateway)
    .overrideProvider(RegistrationExpirationJob)
    .useValue({})
    .compile();

  const app = moduleFixture.createNestApplication<INestApplication<App>>();
  await app.init();
  return { app, gateway };
}
