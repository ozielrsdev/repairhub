import type { SupabaseClient } from '@supabase/supabase-js'
import { parseBudgetItems } from '@repairhub/shared'
import type { BudgetItem } from '@repairhub/shared'

export interface BudgetSuggestion {
  items: BudgetItem[]
  justificativa: string
}

// Pede ao back-end (apps/api) que a IA escolha os itens do orçamento pelo diagnóstico.
// A conta é feita pelo código; aqui só chegam os itens, validados de novo com Zod.
export async function suggestBudget(client: SupabaseClient, serviceId: string): Promise<BudgetSuggestion> {
  const { data } = await client.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Entre com a conta da assistência.')

  let response: Response
  try {
    response = await fetch('/api/ia/orcamento', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ serviceId }),
    })
  } catch {
    throw new Error('Não foi possível falar com a IA agora. Monte o orçamento manualmente.')
  }

  const body = (await response.json().catch(() => null)) as
    | { erro?: string; items?: unknown; justificativa?: unknown }
    | null
  if (!response.ok || !body) {
    throw new Error(body?.erro ?? 'Não foi possível falar com a IA agora. Monte o orçamento manualmente.')
  }
  return {
    items: parseBudgetItems(body.items),
    justificativa: typeof body.justificativa === 'string' ? body.justificativa : '',
  }
}
