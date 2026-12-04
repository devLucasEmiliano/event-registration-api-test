import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { DomainError } from '../../common/errors/domain.error.js';
import { Registration } from '../../registrations/entities/registration.entity.js';

export const PAYMENT_STATUSES = [
  'pending',
  'approved',
  'declined',
  'failed',
  'expired',
  'cancelled',
  'refunded',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

@Entity('payments')
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'registration_id', type: 'uuid' })
  registrationId: string;

  @ManyToOne(() => Registration, (registration) => registration.payments, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'registration_id' })
  registration: Relation<Registration>;

  @Column({ name: 'amount_cents', type: 'int' })
  amountCents: number;

  @Column({ type: 'varchar', length: 20, default: 'pix' })
  method: 'pix';

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: PaymentStatus;

  @Column({
    name: 'gateway_payment_id',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  gatewayPaymentId: string | null;

  @Column({ name: 'pix_code', type: 'text', nullable: true })
  pixCode: string | null;

  @Column({
    name: 'failure_reason',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  failureReason: string | null;

  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true })
  paidAt: Date | null;

  @Column({ name: 'refunded_at', type: 'timestamptz', nullable: true })
  refundedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  // Todas as saídas de "pending" passam por aqui, antes de mudar qualquer campo.
  private assertPending(): void {
    if (this.status !== 'pending') {
      throw new DomainError(
        'PAYMENT_NOT_PENDING',
        'O pagamento não está pendente.',
      );
    }
  }

  approve(now: Date): void {
    this.assertPending();
    this.status = 'approved';
    this.paidAt = now;
  }

  decline(): void {
    this.assertPending();
    this.status = 'declined';
  }

  fail(reason: string): void {
    this.assertPending();
    this.status = 'failed';
    this.failureReason = reason;
  }

  cancel(): void {
    this.assertPending();
    this.status = 'cancelled';
  }

  expire(): void {
    this.assertPending();
    this.status = 'expired';
  }

  refund(now: Date): void {
    if (this.status !== 'approved') {
      throw new DomainError(
        'PAYMENT_NOT_APPROVED',
        'O pagamento não está aprovado.',
      );
    }
    this.status = 'refunded';
    this.refundedAt = now;
  }
}
