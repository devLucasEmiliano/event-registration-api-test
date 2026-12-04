import { extname } from 'node:path';
import { DataSource } from 'typeorm';

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  // .ts quando a CLI roda sobre src/ e .js quando roda sobre dist/ (no Docker).
  // Um glob *.{ts,js} pegaria também os .d.ts que o build gera em dist/.
  migrations: [
    `${import.meta.dirname}/migrations/*${extname(import.meta.filename)}`,
  ],
});
