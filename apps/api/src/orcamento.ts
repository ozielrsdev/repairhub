import { generateText, isStepCount, tool } from 'ai'
import type { LanguageModel } from 'ai'
import { z } from 'zod'
import { calculateBudget, choosePartSource, servicePrice } from '@repairhub/shared'
import type { BudgetItem, BudgetSummary, CatalogService, Service, StockPart, StoreOffer } from '@repairhub/shared'
import { loadPrompt } from './prompts'
import type { ToolLog } from './log'

// Limite de voltas do loop agêntico (cada volta = uma resposta do modelo).
export const MAX_ITER = 6

export interface OrcamentoInput {
  service: Pick<Service, 'equipment' | 'problem' | 'diagnosis'>
  catalog: CatalogService[]
  stock: StockPart[]
  offers: StoreOffer[]
  taxPercent: number
}

export interface Sugestao {
  items: BudgetItem[]
  summary: BudgetSummary | null
  justificativa: string
}

function sameName(a: string, b: string) {
  return a.trim().toLocaleLowerCase('pt-BR') === b.trim().toLocaleLowerCase('pt-BR')
}

// As tools leem só os dados já carregados com o login do dono (RLS) e não gravam nada.
// A conta é sempre de services.ts: a IA só escolhe os itens.
export function buildTools(input: OrcamentoInput, onResult: (sugestao: Sugestao) => void) {
  const { catalog, stock, offers, taxPercent } = input
  const partNames = [...new Set([...stock.map((part) => part.name), ...offers.map((offer) => offer.partName)])]

  return {
    consultarCatalogo: tool({
      description: 'Lista os serviços do catálogo da assistência, com o preço de cada um.',
      inputSchema: z.object({}),
      execute: async () =>
        catalog.map((service) => ({ nome: service.name, preco: servicePrice(service, taxPercent) })),
    }),

    consultarPeca: tool({
      description:
        'Diz de onde viria uma peça: do estoque do dono, se tiver a quantidade, ou da loja mais barata.',
      inputSchema: z.object({
        nome: z.string().describe('Nome da peça, ex.: SSD 240GB'),
        quantidade: z.number().int().min(1).default(1),
      }),
      execute: async ({ nome, quantidade }) => {
        try {
          const part = choosePartSource(nome, quantidade, stock, offers)
          return { ok: true, peca: part }
        } catch (error) {
          return { ok: false, erro: (error as Error).message, pecasConhecidas: partNames }
        }
      },
    }),

    montarOrcamento: tool({
      description: 'Monta o orçamento final com os serviços do catálogo e as peças escolhidas.',
      inputSchema: z.object({
        servicos: z.array(z.string()).describe('Nomes exatos de serviços do catálogo'),
        pecas: z
          .array(z.object({ nome: z.string(), quantidade: z.number().int().min(1) }))
          .default([]),
        justificativa: z.string().max(400),
      }),
      execute: async ({ servicos, pecas, justificativa }) => {
        const items: BudgetItem[] = []
        for (const nome of servicos) {
          const service = catalog.find((item) => sameName(item.name, nome))
          if (!service) {
            return {
              ok: false,
              erro: `"${nome}" não está no catálogo. Use só estes nomes: ${catalog.map((item) => item.name).join(', ')}`,
            }
          }
          items.push({
            kind: 'service',
            name: service.name,
            price: servicePrice(service, taxPercent),
            suppliesCost: service.suppliesCost,
          })
        }
        for (const { nome, quantidade } of pecas) {
          try {
            items.push(choosePartSource(nome, quantidade, stock, offers))
          } catch (error) {
            return { ok: false, erro: (error as Error).message, pecasConhecidas: partNames }
          }
        }

        const summary = items.length > 0 ? calculateBudget(items, taxPercent) : null
        onResult({ items, summary, justificativa })
        return { ok: true, total: summary?.total ?? 0 }
      },
    }),
  }
}

// Monta o texto da OS sem dados pessoais: o nome do cliente não vai para a LLM.
export function osParaPrompt(service: OrcamentoInput['service']): string {
  return [
    '<os>',
    `Equipamento: ${service.equipment}`,
    `Problema relatado: ${service.problem}`,
    `Diagnóstico do técnico: ${service.diagnosis || '(ainda sem diagnóstico)'}`,
    '</os>',
  ].join('\n')
}

export async function sugerirOrcamento(
  model: LanguageModel,
  input: OrcamentoInput,
  log: ToolLog,
): Promise<Sugestao> {
  let sugestao: Sugestao | null = null
  const tools = buildTools(input, (result) => {
    sugestao = result
  })

  await generateText({
    model,
    instructions: loadPrompt('orcamento'),
    prompt: osParaPrompt(input.service),
    tools,
    // Para quando o orçamento foi montado ou no limite de voltas.
    stopWhen: [isStepCount(MAX_ITER), () => sugestao !== null],
    maxRetries: 3,
    onStepFinish: ({ toolCalls, toolResults }) => {
      for (const call of toolCalls) {
        const result = toolResults.find((item) => item.toolCallId === call.toolCallId)
        log({ tool: call.toolName, input: call.input, output: result?.output })
      }
    },
  })

  if (!sugestao) {
    throw new Error('A IA não conseguiu montar o orçamento. Tente de novo ou monte manualmente.')
  }
  return sugestao
}
