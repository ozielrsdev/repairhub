import { Hono } from 'hono'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { LanguageModel } from 'ai'
import { z } from 'zod'
import { consoleToolLog } from './log'
import type { ToolLog } from './log'
import { sugerirOrcamento } from './orcamento'
import type { OrcamentoInput } from './orcamento'

// Dependências injetadas: nos testes entram um modelo falso e dados em memória.
export interface AppDeps {
  getModel: () => { model: LanguageModel; label: string }
  // Valida o token do dono e devolve um cliente do Supabase com o login dele, ou null.
  authenticate: (token: string) => Promise<SupabaseClient | null>
  loadInput: (client: SupabaseClient, serviceId: string) => Promise<OrcamentoInput | null>
  log?: ToolLog
}

const sugerirBody = z.object({ serviceId: z.uuid() })

type Vars = { Variables: { db: SupabaseClient } }

export function createApp(deps: AppDeps) {
  const app = new Hono<Vars>().basePath('/api')

  app.get('/saude', (c) => c.json({ ok: true }))

  // Toda rota abaixo exige o login do dono.
  app.use('/ia/*', async (c, next) => {
    const token = c.req.header('Authorization')?.replace(/^Bearer\s+/i, '')
    const db = token ? await deps.authenticate(token) : null
    if (!db) {
      return c.json({ erro: 'Entre com a conta da assistência.' }, 401)
    }
    c.set('db', db)
    await next()
  })

  app.post('/ia/orcamento', async (c) => {
    const body = sugerirBody.safeParse(await c.req.json().catch(() => null))
    if (!body.success) {
      return c.json({ erro: 'Pedido inválido.' }, 400)
    }

    const input = await deps.loadInput(c.get('db'), body.data.serviceId)
    if (!input) {
      return c.json({ erro: 'Serviço não encontrado.' }, 404)
    }
    if (input.catalog.length === 0) {
      return c.json({ erro: 'Cadastre serviços no catálogo antes de pedir uma sugestão.' }, 422)
    }

    try {
      const { model, label } = deps.getModel()
      console.log(`[ia] orçamento com ${label}`)
      const sugestao = await sugerirOrcamento(model, input, deps.log ?? consoleToolLog)
      return c.json(sugestao)
    } catch (error) {
      console.error('[ia] erro', (error as Error).message)
      return c.json({ erro: friendlyError(error) }, 502)
    }
  })

  return app
}

// Mensagem para o dono, sem detalhe técnico do provedor.
function friendlyError(error: unknown): string {
  const message = (error as Error).message ?? ''
  if (message.startsWith('A IA não conseguiu')) return message
  if (/429|rate limit/i.test(message)) return 'A IA está ocupada agora. Tente de novo em alguns segundos.'
  return 'Não foi possível falar com a IA agora. Tente de novo ou monte o orçamento manualmente.'
}
