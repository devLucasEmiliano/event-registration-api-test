import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRegistrations1796351299350 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
    CREATE TABLE registrations (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      event_id uuid NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
      participant_name varchar(255) NOT NULL,
      participant_email varchar(255) NOT NULL,
      price_cents integer NOT NULL CHECK (price_cents > 0),
      status varchar(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'confirmed', 'expired', 'cancelled')),
      expires_at timestamptz NOT NULL,
      confirmed_at timestamptz,
      cancelled_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
    await queryRunner.query(
      `CREATE INDEX idx_registrations_event_status ON registrations (event_id, status)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE registrations`);
  }
}
