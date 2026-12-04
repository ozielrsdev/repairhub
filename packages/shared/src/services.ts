import { z } from 'zod'
import { SERVICE_STATUSES, URGENCY_LEVELS } from './types'
import type {
  BudgetItem,
  BudgetSummary,
  CatalogService,
  Service,
  ServiceStatus,
  StockPart,
  StoreOffer,
  Urgency,
} from './types'

const URGENCY_ERROR = 'Escolha a urgência: Baixa, Média, Alta ou Crítica'

// O diagnóstico e o serviço realizado não são obrigatórios no cadastro: o diagnóstico é
// exigido ao ir para Em manutenção, e o serviço realizado, ao concluir.
const newServiceSchema = z.object({
  client: z.string().trim().min(1, { message: 'Cliente é obrigatório' }),
  equipment: z.string().trim().min(1, { message: 'Equipamento é obrigatório' }),
  problem: z.string().trim().min(1, { message: 'Descrição do problema é obrigatória' }),
  diagnosis: z.string().trim().default(''),
  serviceDone: z.string().trim().default(''),
  urgency: z.enum(URGENCY_LEVELS, { message: URGENCY_ERROR }).default('Média'),
})

export type NewServiceInput = z.input<typeof newServiceSchema>

export function createService(input: NewServiceInput): Service {
  const result = newServiceSchema.safeParse(input)

  if (!result.success) {
    throw new Error(result.error.issues[0].message)
  }

  return { id: crypto.randomUUID(), ...result.data, budget: null, status: 'Recebido' }
}

// O status anda um passo por vez na ordem de SERVICE_STATUSES, pra frente ou pra trás.
export function changeStatus(service: Service, newStatus: ServiceStatus): Service {
  if (newStatus === service.status) {
    return service
  }

  const currentIndex = SERVICE_STATUSES.indexOf(service.status)
  const newIndex = SERVICE_STATUSES.indexOf(newStatus)

  if (Math.abs(newIndex - currentIndex) !== 1) {
    throw new Error(
      `Não é possível mudar de "${service.status}" para "${newStatus}": o status anda um passo por vez`,
    )
  }

  if (newStatus === 'Em manutenção' && !service.diagnosis.trim()) {
    throw new Error('Preencha o diagnóstico antes de colocar o serviço Em manutenção')
  }

  if (newStatus === 'Em manutenção' && service.budget === null) {
    throw new Error('Registre o orçamento antes de colocar o serviço Em manutenção')
  }

  if (newStatus === 'Concluído' && !service.serviceDone.trim()) {
    throw new Error('Preencha o serviço realizado antes de marcar como Concluído')
  }

  return { ...service, status: newStatus }
}

// Salvar o serviço realizado de um serviço Em manutenção já o conclui: é o único status
// a um passo de Concluído. Nos outros, só registra o texto.
export function updateServiceDone(service: Service, serviceDone: string): Service {
  const text = serviceDone.trim()

  if (service.status === 'Concluído' && !text) {
    throw new Error('Serviço concluído precisa ter o serviço realizado preenchido')
  }

  const updated = { ...service, serviceDone: text }

  if (updated.status === 'Em manutenção' && text) {
    return changeStatus(updated, 'Concluído')
  }

  return updated
}

// O diagnóstico pode ser registrado em qualquer status e não muda o status. Só não pode
// ser apagado depois que o serviço entrou em manutenção, senão a regra seria contornada.
export function updateDiagnosis(service: Service, diagnosis: string): Service {
  const text = diagnosis.trim()

  if ((service.status === 'Em manutenção' || service.status === 'Concluído') && !text) {
    throw new Error('Serviço Em manutenção ou Concluído precisa ter o diagnóstico preenchido')
  }

  return { ...service, diagnosis: text }
}

// A urgência pode mudar em qualquer status (o diagnóstico pode mostrar que é mais grave do
// que parecia) e não mexe no status.
export function updateUrgency(service: Service, urgency: Urgency): Service {
  if (!URGENCY_LEVELS.includes(urgency)) {
    throw new Error(URGENCY_ERROR)
  }

  return { ...service, urgency }
}

// O orçamento pode ser registrado ou trocado em qualquer status, mas sempre com valor
// maior que zero.
export function updateBudget(service: Service, budget: number): Service {
  if (!(budget > 0)) {
    throw new Error('O orçamento precisa ser maior que zero')
  }

  return { ...service, budget }
}

// Mais urgentes primeiro. O sort é estável, então com a mesma urgência fica a ordem de
// chegada da lista recebida.
export function sortByUrgency(services: Service[]): Service[] {
  return [...services].sort(
    (a, b) => URGENCY_LEVELS.indexOf(b.urgency) - URGENCY_LEVELS.indexOf(a.urgency),
  )
}

// Status para os quais o serviço pode ir agora, segundo as regras do changeStatus. A tela
// usa pra destacar as colunas onde dá pra soltar o card.
export function allowedStatuses(service: Service): ServiceStatus[] {
  return SERVICE_STATUSES.filter((status) => {
    if (status === service.status) {
      return false
    }

    try {
      changeStatus(service, status)
      return true
    } catch {
      return false
    }
  })
}

// Quantos serviços há em cada status, com zero nos status vazios.
export function countByStatus(services: Service[]): Record<ServiceStatus, number> {
  const counts = Object.fromEntries(SERVICE_STATUSES.map((status) => [status, 0])) as Record<
    ServiceStatus,
    number
  >

  for (const service of services) {
    counts[service.status] += 1
  }

  return counts
}

// Serviços cujo cliente contém o texto buscado, sem diferença entre maiúsculas e minúsculas.
// Busca vazia (ou só espaços) devolve todos.
export function filterByClient(services: Service[], query: string): Service[] {
  const text = query.trim().toLocaleLowerCase('pt-BR')

  if (!text) {
    return services
  }

  return services.filter((service) => service.client.toLocaleLowerCase('pt-BR').includes(text))
}

const CNPJ_ERROR = 'CNPJ inválido: confira os números digitados'

// Dígito verificador do CNPJ (módulo 11). Cada caractere vale o código ASCII menos 48.
function cnpjCheckDigit(base: string): number {
  let weight = 2
  let sum = 0

  for (let i = base.length - 1; i >= 0; i--) {
    sum += (base.charCodeAt(i) - 48) * weight
    weight = weight === 9 ? 2 : weight + 1
  }

  const rest = sum % 11
  return rest < 2 ? 0 : 11 - rest
}

// CNPJ: 12 letras ou números e 2 dígitos verificadores. Dígitos todos iguais
// (00.000.000/0000-00) fecham a conta, mas não são CNPJ de verdade.
function isValidCnpj(cnpj: string): boolean {
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(cnpj) || /^(.)\1+$/.test(cnpj)) {
    return false
  }

  const first = cnpjCheckDigit(cnpj.slice(0, 12))
  const second = cnpjCheckDigit(cnpj.slice(0, 12) + first)
  return cnpj.slice(12) === `${first}${second}`
}

const agencySignUpSchema = z.object({
  tradeName: z.string().trim().min(1, { message: 'Nome fantasia é obrigatório' }),
  legalName: z.string().trim().min(1, { message: 'Razão social é obrigatória' }),
  cnpj: z
    .string()
    .transform((value) => value.replace(/[.\-/\s]/g, '').toUpperCase())
    .refine((value) => value.length === 14, {
      message: 'O CNPJ precisa ter 14 caracteres, sem contar a pontuação',
      abort: true,
    })
    .refine(isValidCnpj, { message: CNPJ_ERROR }),
  phone: z.string().trim().default(''),
})

export type AgencySignUpInput = z.input<typeof agencySignUpSchema>
export type AgencySignUp = z.output<typeof agencySignUpSchema>

// Dados de criar a conta da assistência, limpos. O CNPJ fica sem pontuação.
export function validateAgencySignUp(input: AgencySignUpInput): AgencySignUp {
  const result = agencySignUpSchema.safeParse(input)

  if (!result.success) {
    throw new Error(result.error.issues[0].message)
  }

  return result.data
}

// ---------------------------------------------------------------------------------------
// Orçamento: catálogo de serviços, estoque e lojas. Toda conta de dinheiro fica aqui, em
// código testado. A IA só escolhe os itens; o valor sempre sai destas funções.

// Arredonda para centavos.
function money(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function checkTax(taxPercent: number) {
  if (!(taxPercent >= 0 && taxPercent < 100)) {
    throw new Error('O imposto precisa estar entre 0% e 99%')
  }
}

// (mão de obra + insumos) com a margem, e o imposto "por dentro": o imposto incide sobre o
// preço final, então divide por (1 − imposto) em vez de somar o %.
export function suggestedPrice(service: CatalogService, taxPercent: number): number {
  checkTax(taxPercent)
  if (service.laborCost < 0 || service.suppliesCost < 0) {
    throw new Error('Mão de obra e insumos não podem ser negativos')
  }
  if (service.marginPercent < 0) {
    throw new Error('A margem não pode ser negativa')
  }

  const base = (service.laborCost + service.suppliesCost) * (1 + service.marginPercent / 100)
  return money(base / (1 - taxPercent / 100))
}

export function servicePrice(service: CatalogService, taxPercent: number): number {
  return service.fixedPrice ?? suggestedPrice(service, taxPercent)
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase('pt-BR') === b.trim().toLocaleLowerCase('pt-BR')
}

function offerPrice(offer: StoreOffer): number {
  return offer.promoPrice ?? offer.price
}

// Menor preço da peça nas lojas, contando a promoção. null se nenhuma loja tem.
export function bestOffer(offers: StoreOffer[], partName: string): StoreOffer | null {
  const matching = offers.filter((offer) => sameName(offer.partName, partName))
  if (matching.length === 0) {
    return null
  }
  return matching.reduce((best, offer) => (offerPrice(offer) < offerPrice(best) ? offer : best))
}

// Primeiro o estoque do dono; se não tiver a quantidade, a melhor oferta das lojas.
export function choosePartSource(
  partName: string,
  quantity: number,
  stock: StockPart[],
  offers: StoreOffer[],
): BudgetItem {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error('A quantidade precisa ser pelo menos 1')
  }

  const inStock = stock.find((part) => sameName(part.name, partName))
  if (inStock && inStock.quantity >= quantity) {
    return { kind: 'part', name: inStock.name, quantity, unitCost: inStock.unitCost, source: 'estoque' }
  }

  const offer = bestOffer(offers, partName)
  if (!offer) {
    throw new Error(`${partName}: sem estoque e sem oferta nas lojas`)
  }
  return {
    kind: 'part',
    name: offer.partName,
    quantity,
    unitCost: offerPrice(offer),
    source: 'loja',
    store: offer.store,
  }
}

// Peça cobrada pelo custo. Custos = insumos dos serviços + peças. Imposto sobre o total.
export function calculateBudget(items: BudgetItem[], taxPercent: number): BudgetSummary {
  checkTax(taxPercent)
  if (items.length === 0) {
    throw new Error('Escolha pelo menos um serviço ou peça')
  }

  let total = 0
  let costs = 0
  for (const item of items) {
    if (item.kind === 'service') {
      total += item.price
      costs += item.suppliesCost
    } else {
      total += item.unitCost * item.quantity
      costs += item.unitCost * item.quantity
    }
  }

  const tax = money((total * taxPercent) / 100)
  total = money(total)
  costs = money(costs)
  return { total, costs, tax, profit: money(total - costs - tax) }
}

// Ao concluir a OS: tira do estoque as peças que saíram dele. Peças de loja não mexem.
export function withdrawStock(stock: StockPart[], items: BudgetItem[]): StockPart[] {
  return stock.map((part) => {
    const used = items
      .filter((item) => item.kind === 'part' && item.source === 'estoque' && sameName(item.name, part.name))
      .reduce((sum, item) => sum + (item.kind === 'part' ? item.quantity : 0), 0)

    if (used > part.quantity) {
      throw new Error(`Estoque insuficiente de ${part.name}: tem ${part.quantity}, precisa de ${used}`)
    }
    return used === 0 ? part : { ...part, quantity: part.quantity - used }
  })
}

export function validateTaxPercent(taxPercent: number): number {
  checkTax(taxPercent)
  return taxPercent
}

const NEGATIVE_COST_ERROR = 'Mão de obra e insumos não podem ser negativos'

const catalogServiceSchema = z.object({
  name: z.string().trim().min(1, { message: 'Nome do serviço é obrigatório' }),
  laborCost: z.number({ message: NEGATIVE_COST_ERROR }).min(0, { message: NEGATIVE_COST_ERROR }),
  suppliesCost: z.number({ message: NEGATIVE_COST_ERROR }).min(0, { message: NEGATIVE_COST_ERROR }),
  marginPercent: z
    .number({ message: 'A margem não pode ser negativa' })
    .min(0, { message: 'A margem não pode ser negativa' }),
  fixedPrice: z
    .number({ message: 'O preço fixo precisa ser maior que zero' })
    .positive({ message: 'O preço fixo precisa ser maior que zero' })
    .nullable()
    .default(null),
})

export type CatalogServiceInput = z.input<typeof catalogServiceSchema>

// Serviço novo do catálogo, ou os dados editados de um que já existe (passe o id).
export function createCatalogService(input: CatalogServiceInput, id?: string): CatalogService {
  const result = catalogServiceSchema.safeParse(input)
  if (!result.success) {
    throw new Error(result.error.issues[0].message)
  }
  return { id: id ?? crypto.randomUUID(), ...result.data }
}

const QUANTITY_ERROR = 'A quantidade precisa ser um número inteiro, 0 ou mais'

const stockPartSchema = z.object({
  name: z.string().trim().min(1, { message: 'Nome da peça é obrigatório' }),
  quantity: z.number({ message: QUANTITY_ERROR }).int({ message: QUANTITY_ERROR }).min(0, { message: QUANTITY_ERROR }),
  unitCost: z
    .number({ message: 'O custo não pode ser negativo' })
    .min(0, { message: 'O custo não pode ser negativo' }),
})

export type StockPartInput = z.input<typeof stockPartSchema>

export function createStockPart(input: StockPartInput, id?: string): StockPart {
  const result = stockPartSchema.safeParse(input)
  if (!result.success) {
    throw new Error(result.error.issues[0].message)
  }
  return { id: id ?? crypto.randomUUID(), ...result.data }
}

// Itens do orçamento vindos de fora do código (banco ou IA): valida o formato com Zod.
const budgetItemSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('service'),
    name: z.string().min(1),
    price: z.number().nonnegative(),
    suppliesCost: z.number().nonnegative(),
  }),
  z.object({
    kind: z.literal('part'),
    name: z.string().min(1),
    quantity: z.number().int().positive(),
    unitCost: z.number().nonnegative(),
    source: z.enum(['estoque', 'loja']),
    store: z.string().optional(),
  }),
])

export function parseBudgetItems(data: unknown): BudgetItem[] {
  const result = z.array(budgetItemSchema).safeParse(data)
  if (!result.success) {
    throw new Error('Itens do orçamento em formato inválido')
  }
  return result.data
}

// Aplica o orçamento na OS: o valor do orçamento vira o total calculado. O resumo volta
// junto para ser gravado no banco: o orçamento salvo não muda se o catálogo mudar depois.
export function applyBudget(
  service: Service,
  items: BudgetItem[],
  taxPercent: number,
): { service: Service; summary: BudgetSummary } {
  if (service.status === 'Concluído') {
    throw new Error('Serviço concluído não pode ter o orçamento alterado')
  }
  const summary = calculateBudget(items, taxPercent)
  return { service: updateBudget(service, summary.total), summary }
}
