// Log de cada tool chamada pela IA. Só nome, entrada e saída das tools: elas não recebem
// nem devolvem dados pessoais de clientes (o nome do cliente não vai para a LLM).
export interface ToolCallLog {
  tool: string
  input: unknown
  output: unknown
}

export type ToolLog = (entry: ToolCallLog) => void

export const consoleToolLog: ToolLog = (entry) => {
  console.log(`[ia] tool ${entry.tool}`, JSON.stringify({ input: entry.input, output: entry.output }))
}
