export type ServiceStatus = 'Recebido' | 'Em análise' | 'Em manutenção' | 'Concluído'

export type Urgency = 'Baixa' | 'Média' | 'Alta' | 'Crítica'

export interface Service {
  id: string
  client: string
  equipment: string
  problem: string
  diagnosis: string
  serviceDone: string
  // Valor do orçamento em reais. null enquanto não foi registrado.
  budget: number | null
  urgency: Urgency
  status: ServiceStatus
}

export const SERVICE_STATUSES: ServiceStatus[] = [
  'Recebido',
  'Em análise',
  'Em manutenção',
  'Concluído',
]

// Do menos para o mais urgente.
export const URGENCY_LEVELS: Urgency[] = ['Baixa', 'Média', 'Alta', 'Crítica']

// Serviço do catálogo da assistência. Preço = fixedPrice, ou o sugerido pela conta
// (suggestedPrice em services.ts) quando fixedPrice é null.
export interface CatalogService {
  id: string
  name: string
  laborCost: number
  suppliesCost: number
  marginPercent: number
  fixedPrice: number | null
}

// Peça no estoque do dono.
export interface StockPart {
  id: string
  name: string
  quantity: number
  unitCost: number
}

// Peça à venda numa loja (simulada no MVP). promoPrice é null sem promoção.
export interface StoreOffer {
  store: string
  partName: string
  price: number
  promoPrice: number | null
}

// Item do orçamento de uma OS. A peça é cobrada do cliente pelo custo (unitCost).
export type BudgetItem =
  | { kind: 'service'; name: string; price: number; suppliesCost: number }
  | {
      kind: 'part'
      name: string
      quantity: number
      unitCost: number
      source: 'estoque' | 'loja'
      store?: string
    }

export interface BudgetSummary {
  total: number
  costs: number
  tax: number
  profit: number
}
