import { ApiProperty } from '@nestjs/swagger';
import { Event } from '../entities/event.entity.js';

export class EventResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: '3f2b8c1e-5d47-4a9b-9c0e-7a1d2f6b8e90',
  })
  id: string;

  @ApiProperty({ example: 'Workshop de NestJS' })
  name: string;

  @ApiProperty({ example: '2027-01-15T19:00:00.000Z' })
  startsAt: Date;

  @ApiProperty({
    type: 'integer',
    example: 30,
    description: 'Número de vagas.',
  })
  capacity: number;

  @ApiProperty({
    type: 'integer',
    example: 15000,
    description: 'Preço em centavos.',
  })
  priceCents: number;

  @ApiProperty({
    type: 'integer',
    example: 12,
    description:
      'Vagas livres agora: a lotação menos as inscrições confirmadas e as pendentes com a reserva dentro do prazo.',
  })
  availableSeats: number;

  // Escolhe campo a campo o que sai na resposta. A entidade tem colunas
  // internas (created_at, updated_at) que não fazem parte do contrato.
  static fromEntity(event: Event, occupied: number): EventResponseDto {
    return {
      id: event.id,
      name: event.name,
      startsAt: event.startsAt,
      capacity: event.capacity,
      priceCents: event.priceCents,
      availableSeats: Math.max(0, event.capacity - occupied),
    };
  }
}
