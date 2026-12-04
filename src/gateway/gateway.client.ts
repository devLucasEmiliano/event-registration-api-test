import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CreatedGatewayPayment } from './gateway.types.js';

type GatewayBody = Record<string, unknown>;

// Único ponto da API que conhece o Juntos Se Faz.
@Injectable()
export class GatewayClient {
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
    const body = await this.post('/payments', {
      amount: input.amountCents / 100,
      currency: 'BRL',
      method: 'pix',
      reference: input.reference,
    });
    return { id: body.id as string, pixCode: body.pix_code as string };
  }

  approve(gatewayPaymentId: string): Promise<void> {
    return this.act(gatewayPaymentId, 'approve');
  }

  decline(gatewayPaymentId: string): Promise<void> {
    return this.act(gatewayPaymentId, 'decline');
  }

  cancel(gatewayPaymentId: string): Promise<void> {
    return this.act(gatewayPaymentId, 'cancel');
  }

  refund(gatewayPaymentId: string): Promise<void> {
    return this.act(gatewayPaymentId, 'refund');
  }

  expire(gatewayPaymentId: string): Promise<void> {
    return this.act(gatewayPaymentId, 'expire');
  }

  private async act(gatewayPaymentId: string, action: string): Promise<void> {
    // O ID vem do gateway; codificado, não consegue mudar a rota chamada.
    const id = encodeURIComponent(gatewayPaymentId);
    await this.post(`/payments/${id}/${action}`, {});
  }

  private async post(path: string, payload: object): Promise<GatewayBody> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    return (await response.json()) as GatewayBody;
  }
}
