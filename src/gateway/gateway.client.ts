import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GatewayError } from './gateway.errors.js';
import type { CreatedGatewayPayment } from './gateway.types.js';

type GatewayBody = Record<string, unknown>;

// Único ponto da API que conhece o Juntos Se Faz.
@Injectable()
export class GatewayClient {
  // Registra só a operação e o status HTTP: nunca o token nem o corpo.
  private readonly logger = new Logger(GatewayClient.name);
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly timeoutMs: number;

  constructor(config: ConfigService) {
    this.baseUrl = config.getOrThrow<string>('GATEWAY_BASE_URL');
    this.token = config.getOrThrow<string>('GATEWAY_TOKEN');
    this.timeoutMs = config.getOrThrow<number>('GATEWAY_TIMEOUT_MS');
  }

  async createPixPayment(input: {
    amountCents: number;
    reference: string;
  }): Promise<CreatedGatewayPayment> {
    // O gateway recebe o valor em reais; a API guarda centavos.
    const body = await this.post(
      'create',
      '/payments',
      {
        amount: input.amountCents / 100,
        currency: 'BRL',
        method: 'pix',
        reference: input.reference,
      },
      (created) =>
        created.status === 'pending' &&
        typeof created.id === 'string' &&
        typeof created.pix_code === 'string',
    );
    return { id: body.id as string, pixCode: body.pix_code as string };
  }

  approve(gatewayPaymentId: string): Promise<void> {
    return this.act(gatewayPaymentId, 'approve', 'approved');
  }

  decline(gatewayPaymentId: string): Promise<void> {
    return this.act(gatewayPaymentId, 'decline', 'declined');
  }

  cancel(gatewayPaymentId: string): Promise<void> {
    return this.act(gatewayPaymentId, 'cancel', 'cancelled');
  }

  refund(gatewayPaymentId: string): Promise<void> {
    return this.act(gatewayPaymentId, 'refund', 'refunded');
  }

  expire(gatewayPaymentId: string): Promise<void> {
    return this.act(gatewayPaymentId, 'expire', 'expired');
  }

  private async act(
    gatewayPaymentId: string,
    action: string,
    expectedStatus: string,
  ): Promise<void> {
    // O ID vem do gateway; codificado, não consegue mudar a rota chamada.
    const id = encodeURIComponent(gatewayPaymentId);
    await this.post(
      action,
      `/payments/${id}/${action}`,
      {},
      (body) => body.status === expectedStatus,
    );
  }

  // Sem nova tentativa: os POST do gateway não são idempotentes.
  private async post(
    operation: string,
    path: string,
    payload: object,
    isExpected: (body: GatewayBody) => boolean,
  ): Promise<GatewayBody> {
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        // Decide pelo status sem ler o corpo: o 429 pode nem vir em JSON.
        this.logger.error(`${operation}: HTTP ${response.status}`);
      } else {
        this.logger.log(`${operation}: HTTP ${response.status}`);
        const body = ((await response.json()) ?? {}) as GatewayBody;
        if (isExpected(body)) {
          return body;
        }
        this.logger.error(`${operation}: unexpected response`);
      }
    } catch (error) {
      // Só o nome: a mensagem de um JSON inválido traz trechos do corpo.
      const name = error instanceof Error ? error.name : 'unknown error';
      this.logger.error(`${operation}: ${name}`);
      if (name === 'TimeoutError') {
        throw new GatewayError(
          'GATEWAY_TIMEOUT',
          'O gateway de pagamento não respondeu a tempo.',
        );
      }
    }
    throw new GatewayError(
      'GATEWAY_ERROR',
      'Falha na comunicação com o gateway de pagamento.',
    );
  }
}
