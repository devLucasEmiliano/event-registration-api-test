import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePayments1796352893081 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
    CREATE TABLE payments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      registration_id uuid NOT NULL REFERENCES registrations(id) ON DELETE RESTRICT,
      amount_cents integer NOT NULL CHECK (amount_cents > 0),
      method varchar(20) NOT NULL DEFAULT 'pix' CHECK (method = 'pix'),
      status varchar(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'declined', 'failed', 'expired', 'cancelled', 'refunded')),
      gateway_payment_id varchar(255),
      pix_code text,
      failure_reason varchar(255),
      paid_at timestamptz,
      refunded_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
    await queryRunner.query(
      `CREATE INDEX idx_payments_registration ON payments (registration_id)`,
    );
    await queryRunner.query(
      `CREATE INDEX idx_payments_status ON payments (status)`,
    );
    // Regra 5: no máximo um pagamento pendente por inscrição.
    await queryRunner.query(
      `CREATE UNIQUE INDEX uq_payments_one_pending ON payments (registration_id) WHERE status = 'pending'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE payments`);
  }
}
