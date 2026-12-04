# Back-end próprio com Hono para as análises com IA

As análises com IA precisam de uma chave de API da LLM. Essa chave não pode ir para o
front-end. Criamos então `apps/api`: um back-end pequeno com Hono, no mesmo monorepo,
que recebe a pergunta do dono, roda o loop com tools e devolve o painel por streaming.

## Opções consideradas

- **Edge Function do Supabase:** a chave também fica protegida, mas roda em Deno, longe
  do resto do código, e é mais difícil testar no Vitest e no CI.
- **Next.js:** obrigaria a reescrever o front, que já funciona em Vite.
- **Express:** funciona, mas o Hono é menor, tipado e roda igual em Node e na Vercel.

## Consequências

- A chave da LLM fica só em variável de ambiente do servidor (`GROQ_API_KEY`), nunca no
  front nem no git.
- O back-end usa o **JWT do dono** para falar com o Supabase. Assim o Row Level Security
  continua valendo também nas consultas da IA (ADR 0002). A `service_role` nunca é usada.
- As tools da IA são só de leitura e agregam no servidor. A LLM recebe resumos, não
  linhas cruas, e nunca recebe o telefone do cliente.
- Provedor e modelo vêm de `AI_PROVIDER` e `AI_MODEL`. Nos testes, um modelo falso.
- Continua valendo o que as ADRs 0001 e 0002 dizem: as regras de negócio ficam em
  `packages/shared`, usadas pelo front e pelo back.
