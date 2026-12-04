import { ApiProperty } from '@nestjs/swagger';
import {
  PAYMENT_STATUSES,
  type Payment,
  type PaymentStatus,
} from '../entities/payment.entity.js';

export class PaymentResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: '5b1d9c3e-7f2a-4e8b-a6d0-2c4f8e1b9a73',
  })
  id: string;

  @ApiProperty({
    format: 'uuid',
    example: '8a6e0804-2bd0-4672-b79d-d97027f9071a',
  })
  registrationId: string;

  @ApiProperty({
    type: 'integer',
    example: 15000,
    description: 'Valor em centavos: o preço gravado na inscrição.',
  })
  amountCents: number;

  @ApiProperty({ enum: ['pix'], example: 'pix' })
  method: 'pix';

  @ApiProperty({ enum: PAYMENT_STATUSES, example: 'pending' })
  status: PaymentStatus;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'payments_0123456789abcdef',
    description:
      'ID do pagamento no gateway. Fica nulo quando a criação no gateway falhou.',
  })
  gatewayPaymentId: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'SIMULATED_PIX_NOT_PAYABLE_payments_0123456789abcdef',
    description:
      'Código Pix copia e cola. No staging o código é simulado e não pode ser pago.',
  })
  pixCode: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    description:
      'Preenchido quando o status é `failed`: `GATEWAY_ERROR` ou `GATEWAY_TIMEOUT`.',
  })
  failureReason: string | null;

  @ApiProperty({ type: Date, nullable: true, example: null })
  paidAt: Date | null;

  @ApiProperty({ type: Date, nullable: true, example: null })
  refundedAt: Date | null;

  @ApiProperty({ example: '2026-12-10T12:05:00.000Z' })
  createdAt: Date;

  // Escolhe campo a campo o que sai na resposta, sem as colunas internas.
  static fromEntity(payment: Payment): PaymentResponseDto {
    return {
      id: payment.id,
      registrationId: payment.registrationId,
      amountCents: payment.amountCents,
      method: payment.method,
      status: payment.status,
      gatewayPaymentId: payment.gatewayPaymentId,
      pixCode: payment.pixCode,
      failureReason: payment.failureReason,
      paidAt: payment.paidAt,
      refundedAt: payment.refundedAt,
      createdAt: payment.createdAt,
    };
  }
}
