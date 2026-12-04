import { describe, expect, test } from 'vitest'
import {
  bestOffer,
  createCatalogService,
  createStockPart,
  parseBudgetItems,
  applyBudget,
  calculateBudget,
  choosePartSource,
  servicePrice,
  suggestedPrice,
  validateTaxPercent,
  withdrawStock,
  createService,
} from '../src/services'
import type { BudgetItem, CatalogService, StockPart, StoreOffer } from '../src/types'

const limpeza: CatalogService = {
  id: 'limpeza',
  name: 'Limpeza interna',
  laborCost: 80,
  suppliesCost: 8,
  marginPercent: 20,
  fixedPrice: null,
}

const ssdEstoque: StockPart = { id: 'ssd', name: 'SSD 240GB', quantity: 2, unitCost: 140 }

const ofertasSsd: StoreOffer[] = [
  { store: 'Loja A', partName: 'SSD 240GB', price: 150, promoPrice: null },
  { store: 'Loja B', partName: 'SSD 240GB', price: 160, promoPrice: 139 },
  { store: 'Loja C', partName: 'SSD 240GB', price: 145, promoPrice: null },
]

describe('[ORC-01] preço sugerido do serviço', () => {
  test('(mão de obra + insumos) com a margem, mais o imposto por dentro', () => {
    // (80 + 8) × 1,20 ÷ (1 − 0,06) = 112,34
    expect(suggestedPrice(limpeza, 6)).toBe(112.34)
  })

  test('sem margem e sem imposto, é só mão de obra + insumos', () => {
    expect(suggestedPrice({ ...limpeza, marginPercent: 0 }, 0)).toBe(88)
  })

  test('recusa imposto de 100% ou mais', () => {
    expect(() => suggestedPrice(limpeza, 100)).toThrow('O imposto precisa estar entre 0% e 99%')
  })

  test('recusa imposto negativo', () => {
    expect(() => suggestedPrice(limpeza, -1)).toThrow('O imposto precisa estar entre 0% e 99%')
  })

  test('recusa margem negativa', () => {
    expect(() => suggestedPrice({ ...limpeza, marginPercent: -5 }, 6)).toThrow(
      'A margem não pode ser negativa',
    )
  })

  test('recusa mão de obra ou insumos negativos', () => {
    expect(() => suggestedPrice({ ...limpeza, laborCost: -1 }, 6)).toThrow(
      'Mão de obra e insumos não podem ser negativos',
    )
  })
})

describe('[ORC-02] preço cobrado do serviço', () => {
  test('usa o preço fixo quando o dono definiu um', () => {
    expect(servicePrice({ ...limpeza, fixedPrice: 100 }, 6)).toBe(100)
  })

  test('sem preço fixo, usa o sugerido', () => {
    expect(servicePrice(limpeza, 6)).toBe(112.34)
  })
})

describe('[ORC-03] melhor oferta das lojas', () => {
  test('escolhe o menor preço, contando a promoção', () => {
    expect(bestOffer(ofertasSsd, 'SSD 240GB')).toEqual(ofertasSsd[1])
  })

  test('compara o nome da peça sem diferenciar maiúsculas', () => {
    expect(bestOffer(ofertasSsd, 'ssd 240gb')?.store).toBe('Loja B')
  })

  test('sem oferta da peça, devolve null', () => {
    expect(bestOffer(ofertasSsd, 'Fonte 500W')).toBeNull()
  })
})

describe('[ORC-04] de onde vem a peça', () => {
  test('usa o estoque quando tem a quantidade', () => {
    expect(choosePartSource('SSD 240GB', 2, [ssdEstoque], ofertasSsd)).toEqual({
      kind: 'part',
      name: 'SSD 240GB',
      quantity: 2,
      unitCost: 140,
      source: 'estoque',
    })
  })

  test('sem estoque suficiente, usa a melhor oferta das lojas', () => {
    expect(choosePartSource('SSD 240GB', 3, [ssdEstoque], ofertasSsd)).toEqual({
      kind: 'part',
      name: 'SSD 240GB',
      quantity: 3,
      unitCost: 139,
      source: 'loja',
      store: 'Loja B',
    })
  })

  test('sem estoque e sem oferta, avisa o dono', () => {
    expect(() => choosePartSource('Fonte 500W', 1, [ssdEstoque], ofertasSsd)).toThrow(
      'Fonte 500W: sem estoque e sem oferta nas lojas',
    )
  })

  test('recusa quantidade menor que 1', () => {
    expect(() => choosePartSource('SSD 240GB', 0, [ssdEstoque], ofertasSsd)).toThrow(
      'A quantidade precisa ser pelo menos 1',
    )
  })
})

describe('[ORC-05] cálculo do orçamento', () => {
  const itens: BudgetItem[] = [
    { kind: 'service', name: 'Limpeza interna', price: 112.34, suppliesCost: 8 },
    { kind: 'part', name: 'SSD 240GB', quantity: 1, unitCost: 139, source: 'loja', store: 'Loja B' },
  ]

  test('total = serviços + peças (peça cobrada pelo custo)', () => {
    expect(calculateBudget(itens, 6).total).toBe(251.34)
  })

  test('custos = insumos dos serviços + custo das peças', () => {
    expect(calculateBudget(itens, 6).costs).toBe(147)
  })

  test('imposto = % sobre o total', () => {
    // 251,34 × 6% = 15,08
    expect(calculateBudget(itens, 6).tax).toBe(15.08)
  })

  test('lucro = total − custos − imposto', () => {
    // 251,34 − 147 − 15,08 = 89,26
    expect(calculateBudget(itens, 6).profit).toBe(89.26)
  })

  test('multiplica a peça pela quantidade', () => {
    const duasPecas: BudgetItem[] = [
      { kind: 'part', name: 'SSD 240GB', quantity: 2, unitCost: 140, source: 'estoque' },
    ]
    expect(calculateBudget(duasPecas, 0).total).toBe(280)
  })

  test('recusa orçamento sem nenhum item', () => {
    expect(() => calculateBudget([], 6)).toThrow('Escolha pelo menos um serviço ou peça')
  })
})

describe('[ORC-06] baixa no estoque ao concluir', () => {
  test('desconta a quantidade usada das peças do estoque', () => {
    const usadas: BudgetItem[] = [
      { kind: 'part', name: 'SSD 240GB', quantity: 1, unitCost: 140, source: 'estoque' },
    ]
    expect(withdrawStock([ssdEstoque], usadas)).toEqual([{ ...ssdEstoque, quantity: 1 }])
  })

  test('peças compradas na loja e serviços não mexem no estoque', () => {
    const itens: BudgetItem[] = [
      { kind: 'service', name: 'Limpeza interna', price: 112.34, suppliesCost: 8 },
      { kind: 'part', name: 'SSD 240GB', quantity: 5, unitCost: 139, source: 'loja', store: 'Loja B' },
    ]
    expect(withdrawStock([ssdEstoque], itens)).toEqual([ssdEstoque])
  })

  test('recusa quando o estoque não tem a quantidade', () => {
    const usadas: BudgetItem[] = [
      { kind: 'part', name: 'SSD 240GB', quantity: 3, unitCost: 140, source: 'estoque' },
    ]
    expect(() => withdrawStock([ssdEstoque], usadas)).toThrow(
      'Estoque insuficiente de SSD 240GB: tem 2, precisa de 3',
    )
  })
})

describe('[ORC-08] cadastro no catálogo', () => {
  const entrada = { name: ' Limpeza interna ', laborCost: 60, suppliesCost: 8, marginPercent: 20 }

  test('cria com id, nome limpo e sem preço fixo', () => {
    const servico = createCatalogService(entrada)
    expect(servico.id).toBeTruthy()
    expect(servico.name).toBe('Limpeza interna')
    expect(servico.fixedPrice).toBeNull()
  })

  test('aceita preço fixo maior que zero', () => {
    expect(createCatalogService({ ...entrada, fixedPrice: 100 }).fixedPrice).toBe(100)
  })

  test('recusa nome vazio', () => {
    expect(() => createCatalogService({ ...entrada, name: '  ' })).toThrow('Nome do serviço é obrigatório')
  })

  test('recusa mão de obra negativa', () => {
    expect(() => createCatalogService({ ...entrada, laborCost: -1 })).toThrow(
      'Mão de obra e insumos não podem ser negativos',
    )
  })

  test('recusa margem negativa', () => {
    expect(() => createCatalogService({ ...entrada, marginPercent: -1 })).toThrow(
      'A margem não pode ser negativa',
    )
  })

  test('recusa preço fixo zero ou negativo', () => {
    expect(() => createCatalogService({ ...entrada, fixedPrice: 0 })).toThrow(
      'O preço fixo precisa ser maior que zero',
    )
  })
})

describe('[ORC-09] cadastro no estoque', () => {
  test('cria a peça com id e nome limpo', () => {
    const peca = createStockPart({ name: ' SSD 240GB ', quantity: 2, unitCost: 140 })
    expect(peca.id).toBeTruthy()
    expect(peca.name).toBe('SSD 240GB')
  })

  test('aceita quantidade zero (peça em falta)', () => {
    expect(createStockPart({ name: 'Fonte 500W', quantity: 0, unitCost: 190 }).quantity).toBe(0)
  })

  test('recusa quantidade negativa ou quebrada', () => {
    expect(() => createStockPart({ name: 'SSD', quantity: -1, unitCost: 1 })).toThrow(
      'A quantidade precisa ser um número inteiro, 0 ou mais',
    )
    expect(() => createStockPart({ name: 'SSD', quantity: 1.5, unitCost: 1 })).toThrow(
      'A quantidade precisa ser um número inteiro, 0 ou mais',
    )
  })

  test('recusa custo negativo', () => {
    expect(() => createStockPart({ name: 'SSD', quantity: 1, unitCost: -1 })).toThrow(
      'O custo não pode ser negativo',
    )
  })

  test('recusa nome vazio', () => {
    expect(() => createStockPart({ name: '', quantity: 1, unitCost: 1 })).toThrow(
      'Nome da peça é obrigatório',
    )
  })
})

describe('[ORC-10] imposto da assistência', () => {
  test('aceita de 0% a 99%', () => {
    expect(validateTaxPercent(0)).toBe(0)
    expect(validateTaxPercent(6)).toBe(6)
  })

  test('recusa 100% ou mais, negativo ou vazio', () => {
    for (const valor of [100, -1, Number.NaN]) {
      expect(() => validateTaxPercent(valor)).toThrow('O imposto precisa estar entre 0% e 99%')
    }
  })
})

describe('[ORC-05] itens do orçamento vindos de fora', () => {
  test('aceita serviços e peças no formato certo', () => {
    const itens = [
      { kind: 'service', name: 'Limpeza interna', price: 112.34, suppliesCost: 8 },
      { kind: 'part', name: 'SSD 240GB', quantity: 1, unitCost: 139, source: 'loja', store: 'Loja B' },
    ]
    expect(parseBudgetItems(itens)).toEqual(itens)
  })

  test('recusa item com formato errado', () => {
    expect(() => parseBudgetItems([{ kind: 'part', name: 'SSD', quantity: -1 }])).toThrow(
      'Itens do orçamento em formato inválido',
    )
  })
})

describe('[ORC-11] aplicar o orçamento na OS', () => {
  const os = createService({ client: 'Padaria', equipment: 'PC', problem: 'Lento' })
  const itens: BudgetItem[] = [
    { kind: 'service', name: 'Limpeza interna', price: 112.34, suppliesCost: 8 },
    { kind: 'part', name: 'SSD 240GB', quantity: 1, unitCost: 139, source: 'loja', store: 'Loja B' },
  ]

  test('o valor do orçamento da OS vira o total calculado', () => {
    expect(applyBudget(os, itens, 6).service.budget).toBe(251.34)
  })

  test('devolve o resumo para gravar junto (total, custos, imposto, lucro)', () => {
    expect(applyBudget(os, itens, 6).summary).toEqual({
      total: 251.34,
      costs: 147,
      tax: 15.08,
      profit: 89.26,
    })
  })

  test('não muda o orçamento de OS concluída', () => {
    const concluida = { ...os, status: 'Concluído' as const }
    expect(() => applyBudget(concluida, itens, 6)).toThrow('Serviço concluído não pode ter o orçamento alterado')
  })

  test('recusa orçamento sem itens', () => {
    expect(() => applyBudget(os, [], 6)).toThrow('Escolha pelo menos um serviço ou peça')
  })
})
