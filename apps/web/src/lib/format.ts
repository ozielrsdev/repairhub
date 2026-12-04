const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export function formatMoney(value: number): string {
  return currency.format(value)
}

// Texto do campo para número. Aceita vírgula. Campo vazio vira NaN, e a regra recusa.
export function parseNumber(text: string): number {
  const clean = text.trim().replace(',', '.')
  return clean === '' ? Number.NaN : Number(clean)
}
