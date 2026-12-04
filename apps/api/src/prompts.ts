import { readFileSync } from 'node:fs'

// Prompts ficam em arquivos .md (apps/api/prompts), fora do código.
const cache = new Map<string, string>()

export function loadPrompt(name: string): string {
  let text = cache.get(name)
  if (text === undefined) {
    text = readFileSync(new URL(`../prompts/${name}.md`, import.meta.url), 'utf8')
    cache.set(name, text)
  }
  return text
}
