import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateEvents1796349741861 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
    CREATE TABLE events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name varchar(255) NOT NULL,
      starts_at timestamptz NOT NULL,
      capacity integer NOT NULL CHECK (capacity >= 1),
      price_cents integer NOT NULL CHECK (price_cents > 0),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE events`);
  }
}
