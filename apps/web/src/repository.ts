import type { SupabaseClient } from '@supabase/supabase-js'
import { parseBudgetItems } from '@repairhub/shared'
import type {
  BudgetItem,
  BudgetSummary,
  CatalogService,
  Service,
  ServiceStatus,
  StockPart,
  StoreOffer,
  Urgency,
} from '@repairhub/shared'

// O erro técnico do banco não vai pra tela: pode ter detalhe interno e está em inglês.
const SAVE_ERROR = 'Não foi possível salvar. Confira sua conexão e tente de novo.'
const LOAD_ERROR = 'Não foi possível carregar os dados. Confira sua conexão e recarregue a página.'

const SERVICE_COLUMNS =
  'id, cliente, equipamento, problema, diagnostico, servico_realizado, orcamento, urgencia, status'

// Linha da tabela ordens_servico (supabase/migrations/0001_assistencias_e_os.sql).
export interface ServiceRow {
  id: string
  cliente: string
  equipamento: string
  problema: string
  diagnostico: string
  servico_realizado: string
  orcamento: number | null
  urgencia: Urgency
  status: ServiceStatus
}

export function rowToService(row: ServiceRow): Service {
  return {
    id: row.id,
    client: row.cliente,
    equipment: row.equipamento,
    problem: row.problema,
    diagnosis: row.diagnostico,
    serviceDone: row.servico_realizado,
    budget: row.orcamento,
    urgency: row.urgencia,
    status: row.status,
  }
}

export function serviceToRow(service: Service): ServiceRow {
  return {
    id: service.id,
    cliente: service.client,
    equipamento: service.equipment,
    problema: service.problem,
    diagnostico: service.diagnosis,
    servico_realizado: service.serviceDone,
    orcamento: service.budget,
    urgencia: service.urgency,
    status: service.status,
  }
}

// Assistência do dono logado (o Row Level Security só devolve a dele).
export interface Agency {
  tradeName: string
  legalName: string
  cnpj: string
  // Imposto em % sobre o valor cobrado (migração 0003).
  taxPercent: number
}

export async function loadAgency(client: SupabaseClient): Promise<Agency> {
  const { data, error } = await client
    .from('assistencias')
    .select('nome_fantasia, razao_social, cnpj, imposto_percent')
    .single()

  if (error) {
    throw new Error(LOAD_ERROR)
  }

  return {
    tradeName: data.nome_fantasia,
    legalName: data.razao_social,
    cnpj: data.cnpj,
    taxPercent: Number(data.imposto_percent),
  }
}

// OS da assistência do dono logado, na ordem de chegada (o sortByUrgency depende dela).
export async function loadServices(client: SupabaseClient): Promise<Service[]> {
  const { data, error } = await client
    .from('ordens_servico')
    .select(SERVICE_COLUMNS)
    .order('criado_em')

  if (error) {
    throw new Error(LOAD_ERROR)
  }

  return (data as ServiceRow[]).map(rowToService)
}

export async function insertService(client: SupabaseClient, service: Service): Promise<void> {
  const { error } = await client.from('ordens_servico').insert(serviceToRow(service))

  if (error) {
    throw new Error(SAVE_ERROR)
  }
}

// Sem linha alterada quer dizer que a OS não existe ou é de outra assistência.
export async function saveService(client: SupabaseClient, service: Service): Promise<void> {
  const { id, ...fields } = serviceToRow(service)
  const { data, error } = await client
    .from('ordens_servico')
    .update(fields)
    .eq('id', id)
    .select('id')

  if (error) {
    throw new Error(SAVE_ERROR)
  }

  if (data.length === 0) {
    throw new Error('Serviço não encontrado')
  }
}

// ---------------------------------------------------------------------------------------
// Catálogo, estoque e lojas (supabase/migrations/0003_catalogo_estoque_lojas.sql).
// O Row Level Security só devolve e só deixa alterar o que é da assistência do dono.

// Sem linha afetada quer dizer que o registro não existe ou é de outra assistência.
async function mustAffect(
  query: PromiseLike<{ data: unknown[] | null; error: unknown }>,
  notFound: string,
): Promise<void> {
  const { data, error } = await query
  if (error) {
    throw new Error(SAVE_ERROR)
  }
  if (!data || data.length === 0) {
    throw new Error(notFound)
  }
}

interface CatalogRow {
  id: string
  nome: string
  mao_de_obra: number
  insumos: number
  margem_percent: number
  preco_fixo: number | null
}

function rowToCatalog(row: CatalogRow): CatalogService {
  return {
    id: row.id,
    name: row.nome,
    laborCost: Number(row.mao_de_obra),
    suppliesCost: Number(row.insumos),
    marginPercent: Number(row.margem_percent),
    fixedPrice: row.preco_fixo === null ? null : Number(row.preco_fixo),
  }
}

function catalogToRow(service: CatalogService): CatalogRow {
  return {
    id: service.id,
    nome: service.name,
    mao_de_obra: service.laborCost,
    insumos: service.suppliesCost,
    margem_percent: service.marginPercent,
    preco_fixo: service.fixedPrice,
  }
}

export async function loadCatalog(client: SupabaseClient): Promise<CatalogService[]> {
  const { data, error } = await client
    .from('catalogo_servicos')
    .select('id, nome, mao_de_obra, insumos, margem_percent, preco_fixo')
    .order('nome')
  if (error) {
    throw new Error(LOAD_ERROR)
  }
  return (data as CatalogRow[]).map(rowToCatalog)
}

export async function insertCatalogService(client: SupabaseClient, service: CatalogService): Promise<void> {
  const { error } = await client.from('catalogo_servicos').insert(catalogToRow(service))
  if (error) {
    throw new Error(error.code === '23505' ? 'Já existe um serviço com esse nome' : SAVE_ERROR)
  }
}

export async function saveCatalogService(client: SupabaseClient, service: CatalogService): Promise<void> {
  const { id, ...fields } = catalogToRow(service)
  await mustAffect(
    client.from('catalogo_servicos').update(fields).eq('id', id).select('id'),
    'Serviço do catálogo não encontrado',
  )
}

export async function deleteCatalogService(client: SupabaseClient, id: string): Promise<void> {
  await mustAffect(
    client.from('catalogo_servicos').delete().eq('id', id).select('id'),
    'Serviço do catálogo não encontrado',
  )
}

interface StockRow {
  id: string
  nome: string
  quantidade: number
  custo_unitario: number
}

function rowToStock(row: StockRow): StockPart {
  return {
    id: row.id,
    name: row.nome,
    quantity: Number(row.quantidade),
    unitCost: Number(row.custo_unitario),
  }
}

function stockToRow(part: StockPart): StockRow {
  return { id: part.id, nome: part.name, quantidade: part.quantity, custo_unitario: part.unitCost }
}

export async function loadStock(client: SupabaseClient): Promise<StockPart[]> {
  const { data, error } = await client
    .from('estoque_pecas')
    .select('id, nome, quantidade, custo_unitario')
    .order('nome')
  if (error) {
    throw new Error(LOAD_ERROR)
  }
  return (data as StockRow[]).map(rowToStock)
}

export async function insertStockPart(client: SupabaseClient, part: StockPart): Promise<void> {
  const { error } = await client.from('estoque_pecas').insert(stockToRow(part))
  if (error) {
    throw new Error(error.code === '23505' ? 'Já existe uma peça com esse nome no estoque' : SAVE_ERROR)
  }
}

export async function saveStockPart(client: SupabaseClient, part: StockPart): Promise<void> {
  const { id, ...fields } = stockToRow(part)
  await mustAffect(
    client.from('estoque_pecas').update(fields).eq('id', id).select('id'),
    'Peça não encontrada no estoque',
  )
}

export async function deleteStockPart(client: SupabaseClient, id: string): Promise<void> {
  await mustAffect(
    client.from('estoque_pecas').delete().eq('id', id).select('id'),
    'Peça não encontrada no estoque',
  )
}

export async function loadOffers(client: SupabaseClient): Promise<StoreOffer[]> {
  const { data, error } = await client
    .from('lojas_ofertas')
    .select('loja, peca, preco, preco_promocional')
    .order('peca')
  if (error) {
    throw new Error(LOAD_ERROR)
  }
  return data.map((row) => ({
    store: row.loja,
    partName: row.peca,
    price: Number(row.preco),
    promoPrice: row.preco_promocional === null ? null : Number(row.preco_promocional),
  }))
}

// Catálogo, estoque e OS concluídas de exemplo, na assistência do dono logado.
export async function loadSampleData(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc('carregar_dados_exemplo')
  if (error) {
    throw new Error(
      error.message.includes('já foram carregados')
        ? 'Os dados de exemplo já foram carregados'
        : SAVE_ERROR,
    )
  }
}

// Imposto da assistência do dono logado (o Row Level Security só deixa alterar a dele).
export async function saveTaxPercent(client: SupabaseClient, taxPercent: number): Promise<void> {
  await mustAffect(
    client.from('assistencias').update({ imposto_percent: taxPercent }).not('id', 'is', null).select('id'),
    'Assistência não encontrada',
  )
}

// Itens do orçamento de cada OS, por id. Validados com Zod ao sair do banco.
export async function loadBudgetItems(client: SupabaseClient): Promise<Record<string, BudgetItem[]>> {
  const { data, error } = await client.from('ordens_servico').select('id, itens_orcamento')
  if (error) {
    throw new Error(LOAD_ERROR)
  }
  return Object.fromEntries(data.map((row) => [row.id, parseBudgetItems(row.itens_orcamento)]))
}

// Grava os itens e o resumo do orçamento (já calculados por applyBudget em services.ts).
export async function saveBudget(
  client: SupabaseClient,
  serviceId: string,
  items: BudgetItem[],
  summary: BudgetSummary,
): Promise<void> {
  await mustAffect(
    client
      .from('ordens_servico')
      .update({
        itens_orcamento: items,
        orcamento: summary.total,
        custos_orcamento: summary.costs,
        imposto_orcamento: summary.tax,
        lucro_orcamento: summary.profit,
      })
      .eq('id', serviceId)
      .select('id'),
    'Serviço não encontrado',
  )
}
