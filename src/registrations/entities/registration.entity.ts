import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { DomainError } from '../../common/errors/domain.error.js';
import { Event } from '../../events/entities/event.entity.js';
import { Payment } from '../../payments/entities/payment.entity.js';

export const REGISTRATION_STATUSES = [
  'pending',
  'confirmed',
  'expired',
  'cancelled',
] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];

@Entity('registrations')
export class Registration {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'event_id', type: 'uuid' })
  eventId: string;

  @ManyToOne(() => Event, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'event_id' })
  event: Relation<Event>;

  @Column({ name: 'participant_name', type: 'varchar', length: 255 })
  participantName: string;

  @Column({ name: 'participant_email', type: 'varchar', length: 255 })
  participantEmail: string;

  @Column({ name: 'price_cents', type: 'int' })
  priceCents: number;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: RegistrationStatus;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  @Column({ name: 'confirmed_at', type: 'timestamptz', nullable: true })
  confirmedAt: Date | null;

  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @OneToMany(() => Payment, (payment) => payment.registration)
  payments: Relation<Payment[]>;

  // Só uma inscrição pendente e dentro do prazo aceita pagamento.
  assertAcceptsPayment(now: Date): void {
    if (this.status !== 'pending') {
      throw new DomainError(
        'REGISTRATION_NOT_PENDING',
        'A inscrição não está pendente.',
      );
    }
    if (this.expiresAt <= now) {
      throw new DomainError(
        'RESERVATION_EXPIRED',
        'O prazo da reserva venceu.',
      );
    }
  }

  confirm(now: Date): void {
    this.assertAcceptsPayment(now);
    this.status = 'confirmed';
    this.confirmedAt = now;
  }

  cancel(now: Date): void {
    if (this.status !== 'pending' && this.status !== 'confirmed') {
      throw new DomainError(
        'REGISTRATION_NOT_PENDING',
        'A inscrição já foi cancelada ou expirou.',
      );
    }
    this.status = 'cancelled';
    this.cancelledAt = now;
  }

  expire(): void {
    if (this.status !== 'pending') {
      throw new DomainError(
        'REGISTRATION_NOT_PENDING',
        'A inscrição não está pendente.',
      );
    }
    this.status = 'expired';
  }
}
