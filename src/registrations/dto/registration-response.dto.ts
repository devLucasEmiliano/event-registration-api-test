import { ApiProperty } from '@nestjs/swagger';
import { PaymentResponseDto } from '../../payments/dto/payment-response.dto.js';
import {
  REGISTRATION_STATUSES,
  type Registration,
  type RegistrationStatus,
} from '../entities/registration.entity.js';

export class RegistrationResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: '8a6e0804-2bd0-4672-b79d-d97027f9071a',
  })
  id: string;

  @ApiProperty({
    format: 'uuid',
    example: '3f2b8c1e-5d47-4a9b-9c0e-7a1d2f6b8e90',
  })
  eventId: string;

  @ApiProperty({ example: 'Ana Souza' })
  participantName: string;

  @ApiProperty({ example: 'ana@example.com' })
  participantEmail: string;

  @ApiProperty({
    type: 'integer',
    example: 15000,
    description: 'Preço do evento no momento da inscrição, em centavos.',
  })
  priceCents: number;

  @ApiProperty({ enum: REGISTRATION_STATUSES, example: 'pending' })
  status: RegistrationStatus;

  @ApiProperty({
    example: '2026-12-10T12:30:00.000Z',
    description: 'Fim do prazo da reserva. Depois dele, a vaga é liberada.',
  })
  expiresAt: Date;

  @ApiProperty({ type: Date, nullable: true, example: null })
  confirmedAt: Date | null;

  @ApiProperty({ type: Date, nullable: true, example: null })
  cancelledAt: Date | null;

  @ApiProperty({
    type: [PaymentResponseDto],
    description: 'Tentativas de pagamento, da mais antiga para a mais recente.',
  })
  payments: PaymentResponseDto[];

  // Escolhe campo a campo o que sai na resposta, sem as colunas internas.
  static fromEntity(registration: Registration): RegistrationResponseDto {
    return {
      id: registration.id,
      eventId: registration.eventId,
      participantName: registration.participantName,
      participantEmail: registration.participantEmail,
      priceCents: registration.priceCents,
      status: registration.status,
      expiresAt: registration.expiresAt,
      confirmedAt: registration.confirmedAt,
      cancelledAt: registration.cancelledAt,
      payments: registration.payments.map((payment) =>
        PaymentResponseDto.fromEntity(payment),
      ),
    };
  }
}
