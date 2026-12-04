import { createGroq } from '@ai-sdk/groq'
import type { LanguageModel } from 'ai'

// Provedor e modelo vêm de variáveis de ambiente (IA-07). A chave fica só no servidor.
//   AI_PROVIDER = groq   (padrão)
//   AI_MODEL    = opcional; sobrescreve o modelo padrão
const DEFAULT_MODELS = { groq: 'openai/gpt-oss-120b' } as const

export function getModel(env: Record<string, string | undefined> = process.env): {
  model: LanguageModel
  label: string
} {
  const provider = (env.AI_PROVIDER?.trim().toLowerCase() || 'groq') as keyof typeof DEFAULT_MODELS
  if (!(provider in DEFAULT_MODELS)) {
    throw new Error(`AI_PROVIDER="${provider}" não é suportado. Use: ${Object.keys(DEFAULT_MODELS).join(', ')}.`)
  }
  if (!env.GROQ_API_KEY?.trim()) {
    throw new Error('GROQ_API_KEY não está definida no ambiente do servidor.')
  }
  const modelId = env.AI_MODEL?.trim() || DEFAULT_MODELS[provider]
  return { model: createGroq({ apiKey: env.GROQ_API_KEY })(modelId), label: `${provider}/${modelId}` }
}
