import { createClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { CatalogService, StockPart, StoreOffer } from '@repairhub/shared'
import type { OrcamentoInput } from './orcamento'

// O back-end fala com o Supabase com o login do dono (o token que veio do front), nunca com
// a service_role. Assim o Row Level Security continua valendo nas consultas da IA (ISO-03).
export function clientForToken(token: string, env: Record<string, string | undefined> = process.env): SupabaseClient {
  const url = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL
  const anonKey = env.SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_ANON_KEY
  if (!url || !anonKey) {
    throw new Error('Faltam SUPABASE_URL e SUPABASE_ANON_KEY no ambiente do servidor.')
  }
  return createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

const LOAD_ERROR = 'Não foi possível carregar os dados da assistência.'

// Só leitura. OS de outra assistência não aparece (RLS) e vira "não encontrado".
export async function loadOrcamentoInput(client: SupabaseClient, serviceId: string): Promise<OrcamentoInput | null> {
  const [os, catalogo, estoque, ofertas, assistencia] = await Promise.all([
    client.from('ordens_servico').select('equipamento, problema, diagnostico').eq('id', serviceId).maybeSingle(),
    client.from('catalogo_servicos').select('id, nome, mao_de_obra, insumos, margem_percent, preco_fixo'),
    client.from('estoque_pecas').select('id, nome, quantidade, custo_unitario'),
    client.from('lojas_ofertas').select('loja, peca, preco, preco_promocional'),
    client.from('assistencias').select('imposto_percent').maybeSingle(),
  ])
  for (const result of [os, catalogo, estoque, ofertas, assistencia]) {
    if (result.error) throw new Error(LOAD_ERROR)
  }
  if (!os.data || !assistencia.data) return null

  const catalog: CatalogService[] = (catalogo.data ?? []).map((row) => ({
    id: row.id,
    name: row.nome,
    laborCost: Number(row.mao_de_obra),
    suppliesCost: Number(row.insumos),
    marginPercent: Number(row.margem_percent),
    fixedPrice: row.preco_fixo === null ? null : Number(row.preco_fixo),
  }))
  const stock: StockPart[] = (estoque.data ?? []).map((row) => ({
    id: row.id,
    name: row.nome,
    quantity: Number(row.quantidade),
    unitCost: Number(row.custo_unitario),
  }))
  const offers: StoreOffer[] = (ofertas.data ?? []).map((row) => ({
    store: row.loja,
    partName: row.peca,
    price: Number(row.preco),
    promoPrice: row.preco_promocional === null ? null : Number(row.preco_promocional),
  }))

  return {
    service: { equipment: os.data.equipamento, problem: os.data.problema, diagnosis: os.data.diagnostico },
    catalog,
    stock,
    offers,
    taxPercent: Number(assistencia.data.imposto_percent),
  }
}
