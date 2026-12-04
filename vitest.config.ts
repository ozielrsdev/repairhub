import { defineConfig } from 'vitest/config'

// Cada pacote do monorepo roda com a própria configuração (apps/web/vite.config.ts,
// packages/shared/vitest.config.ts).
export default defineConfig({
  test: {
    projects: ['apps/web', 'apps/api', 'packages/shared'],
  },
})
