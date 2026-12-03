import { DataSource } from 'typeorm';

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  migrations: [import.meta.dirname + '/migrations/*.ts'],
});
