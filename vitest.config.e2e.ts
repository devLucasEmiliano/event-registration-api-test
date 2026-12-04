import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Um arquivo por vez: a expiração de reservas age sobre a tabela inteira.
    fileParallelism: false,
    // Antes de cada teste, o gateway falso volta ao padrão: nenhum retorno
    // trocado por um teste vaza para o seguinte.
    mockReset: true,
  },
});
