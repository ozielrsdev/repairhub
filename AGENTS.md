# RepairHub

SaaS para assistências técnicas organizarem as Ordens de Serviço. Cada assistência só vê
os próprios dados; só o dono entra. Visão: `docs/visao-plataforma.md`. Plano:
`docs/plano-plataforma.md`. Termos: `GLOSSARY.md` (use-os). ADRs: `docs/adr/`.
Problema e evidências: `docs/problema.md`. Requisitos (EARS, com IDs): `docs/spec.md`.
Skills e subagentes: `.agents/` (aponta para `.claude/`). Nota fiscal fora do escopo.

## Stack
- Monorepo npm: `apps/web` (React 19 + Vite + TS), `packages/shared` (regras e tipos, Zod).
- Regras em `packages/shared/src/services.ts`; banco em `apps/web/src/repository.ts`;
  login em `apps/web/src/auth.ts`.
- Supabase com RLS (`supabase/migrations/`, rodar em ordem). Env no `.env.local` da raiz;
  teste de isolamento usa `TEST_SUPABASE_*` no `.env.test.local` (sem elas: skipped).

## Comandos
`npm install` · `npm run dev` (:5173) · `npm test` · `npm run build` · `npm run lint`

## Regras
- Testes são a especificação: nunca edite um teste para passar; mudar regra exige minha
  aprovação e o teste muda antes do código. Teste novo pode.
- Antes de dizer que terminou: rode test, build e lint (mostre o resultado) e teste o fluxo
  na tela: cadastrar → avançar status → registrar serviço → concluir.
- Não instale dependência sem perguntar.
- Regra nova: em `services.ts`, com teste antes (skill `tdd`); regras críticas também no banco.
  Erros em português, para o usuário.
- Tabela nova: campo da assistência + RLS + teste de que outra assistência não lê nem altera.
- `service_role` nunca no front nem no git. CPF, telefone e endereço nunca em log ou erro.

## Como trabalhar comigo
- Mostre o plano antes de criar ou mudar arquivos e espere eu confirmar.
- Se um pedido conflitar com uma regra, avise e dê opções.
- Repo: https://github.com/ozielrsdev/repairhub
