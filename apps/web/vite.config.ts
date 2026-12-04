/// <reference types="vitest/config" />
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// Os arquivos .env ficam na raiz do monorepo, compartilhados com o back-end. Só as
// variáveis com prefixo VITE_ chegam ao navegador.
const envDir = path.resolve(import.meta.dirname, '../..')

// https://vite.dev/config/
export default defineConfig({
  envDir,
  plugins: [react(), tailwindcss()],
  // O back-end (apps/api) roda na 8787; em dev o Vite repassa /api para ele.
  server: {
    proxy: { '/api': 'http://localhost:8787' },
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    name: 'web',
    // Variáveis TEST_SUPABASE_* do .env.test.local, para o teste de separação entre
    // assistências (apps/web/tests/isolamento.test.ts). Só existem nos testes, nunca no app.
    // A VITE_SUPABASE_URL (do app) vem junto só para o teste conferir que não está
    // apontando para o banco das assistências; a chave do app não é carregada.
    env: loadEnv('test', envDir, ['TEST_', 'VITE_SUPABASE_URL']),
  },
})
