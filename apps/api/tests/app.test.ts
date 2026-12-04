import { describe, expect, test } from 'vitest'
import { MockLanguageModelV4 } from 'ai/test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createApp } from '../src/app'
import type { AppDeps } from '../src/app'
import type { OrcamentoInput } from '../src/orcamento'

const ID_DA_OS = '7d1f0c2e-4b8a-4c1e-9f2a-1a2b3c4d5e6f'
const input: OrcamentoInput = {
  service: { equipment: 'Notebook', problem: 'Lento', diagnosis: 'Pasta seca' },
  catalog: [{ id: '1', name: 'Troca de pasta térmica', laborCost: 40, suppliesCost: 10, marginPercent: 20, fixedPrice: null }],
  stock: [],
  offers: [],
  taxPercent: 6,
}
const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
}
const modeloQueMonta = () =>
  new MockLanguageModelV4({
    doGenerate: {
      content: [
        {
          type: 'tool-call',
          toolCallId: 'c1',
          toolName: 'montarOrcamento',
          input: JSON.stringify({ servicos: ['Troca de pasta térmica'], pecas: [], justificativa: 'Pasta seca.' }),
        },
      ],
      finishReason: { unified: 'tool-calls', raw: undefined },
      usage,
      warnings: [],
    },
  })

const db = {} as SupabaseClient
function app(overrides: Partial<AppDeps> = {}) {
  return createApp({
    getModel: () => ({ model: modeloQueMonta(), label: 'mock' }),
    authenticate: async (token) => (token === 'token-do-dono' ? db : null),
    loadInput: async (_client, id) => (id === ID_DA_OS ? input : null),
    log: () => {},
    ...overrides,
  })
}

function pedir(body: unknown, token: string | null = 'token-do-dono', target = app()) {
  return target.request('/api/ia/orcamento', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })
}

describe('POST /api/ia/orcamento', () => {
  test('[ISO-03] sem login, recusa', async () => {
    const res = await pedir({ serviceId: ID_DA_OS }, null)
    expect(res.status).toBe(401)
  })

  test('[ISO-03] token inválido, recusa', async () => {
    const res = await pedir({ serviceId: ID_DA_OS }, 'token-falso')
    expect(res.status).toBe(401)
  })

  test('valida a entrada com Zod', async () => {
    const res = await pedir({ serviceId: 'não é uuid' })
    expect(res.status).toBe(400)
  })

  test('[ISO-03] OS que o login do dono não enxerga (outra assistência) dá 404', async () => {
    const res = await pedir({ serviceId: crypto.randomUUID() })
    expect(res.status).toBe(404)
  })

  test('sem catálogo, pede para cadastrar antes', async () => {
    const res = await pedir({ serviceId: ID_DA_OS }, 'token-do-dono', app({
      loadInput: async () => ({ ...input, catalog: [] }),
    }))
    expect(res.status).toBe(422)
  })

  test('[IA-01] devolve os itens e o resumo calculado', async () => {
    const res = await pedir({ serviceId: ID_DA_OS })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { items: unknown[]; summary: { total: number }; justificativa: string }
    expect(body.items).toHaveLength(1)
    expect(body.summary.total).toBe(63.83)
    expect(body.justificativa).toBe('Pasta seca.')
  })

  test('erro do provedor vira mensagem amigável, sem detalhe técnico', async () => {
    const res = await pedir({ serviceId: ID_DA_OS }, 'token-do-dono', app({
      getModel: () => {
        throw new Error('429 rate limit exceeded for key gsk_abc')
      },
    }))
    expect(res.status).toBe(502)
    const body = (await res.json()) as { erro: string }
    expect(body.erro).toBe('A IA está ocupada agora. Tente de novo em alguns segundos.')
    expect(JSON.stringify(body)).not.toContain('gsk_')
  })
})
