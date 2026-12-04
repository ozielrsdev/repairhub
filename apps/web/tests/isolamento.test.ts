import { createClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import {
  deleteCatalogService,
  deleteStockPart,
  insertCatalogService,
  insertService,
  insertStockPart,
  loadAgency,
  loadCatalog,
  loadOffers,
  loadSampleData,
  loadServices,
  loadStock,
  saveCatalogService,
  saveService,
  saveStockPart,
  serviceToRow,
} from '../src/repository'
import { createService } from '@repairhub/shared'
import type { CatalogService, Service, StockPart } from '@repairhub/shared'

// ADR 0002: uma assistência nunca lê nem altera os dados de outra. Roda contra um
// projeto do Supabase SÓ DE TESTE (cria e apaga contas), configurado no .env.test.local.
const url = process.env.TEST_SUPABASE_URL
const anonKey = process.env.TEST_SUPABASE_ANON_KEY
const serviceRoleKey = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY
// Sem as variáveis, os testes aparecem como "skipped" no resumo do npm test.
const configured = Boolean(url && anonKey && serviceRoleKey)

// Trava: o teste cria e apaga contas com a chave secreta. Nunca no banco das assistências.
if (configured && url === process.env.VITE_SUPABASE_URL) {
  throw new Error(
    'TEST_SUPABASE_URL aponta para o mesmo projeto do app (VITE_SUPABASE_URL). Use um projeto só de teste.',
  )
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } }
const password = 'senha-de-teste-123'

// CNPJ válido e diferente a cada execução (o banco não aceita CNPJ repetido).
function randomCnpj(): string {
  const checkDigit = (base: string) => {
    let weight = 2
    let sum = 0
    for (let i = base.length - 1; i >= 0; i--) {
      sum += Number(base[i]) * weight
      weight = weight === 9 ? 2 : weight + 1
    }
    return sum % 11 < 2 ? 0 : 11 - (sum % 11)
  }
  const base = Array.from({ length: 8 }, () => Math.floor(Math.random() * 10)).join('') + '0001'
  const first = checkDigit(base)
  return base + first + checkDigit(base + first)
}

describe.skipIf(!configured)('separação entre assistências (banco de teste)', () => {
  let admin: SupabaseClient
  let donoA: SupabaseClient
  let donoB: SupabaseClient
  const userIds: string[] = []
  let assistenciaA = ''
  let osDeA: Service
  const catalogoDeA: CatalogService = {
    id: crypto.randomUUID(),
    name: 'Limpeza interna',
    laborCost: 60,
    suppliesCost: 8,
    marginPercent: 20,
    fixedPrice: null,
  }
  const pecaDeA: StockPart = { id: crypto.randomUUID(), name: 'SSD 240GB', quantity: 2, unitCost: 140 }

  async function criarDono(nome: string): Promise<SupabaseClient> {
    const email = `teste-${nome}-${Date.now()}@repairhub.test`
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        nome_fantasia: `Assistência ${nome}`,
        razao_social: `Assistência ${nome} Ltda`,
        cnpj: randomCnpj(),
        telefone: '',
      },
    })
    if (error) throw error
    userIds.push(data.user.id)

    const client = createClient(url!, anonKey!, noSession)
    const { error: signInError } = await client.auth.signInWithPassword({ email, password })
    if (signInError) throw signInError
    return client
  }

  beforeAll(async () => {
    admin = createClient(url!, serviceRoleKey!, noSession)
    donoA = await criarDono('A')
    donoB = await criarDono('B')

    const { data } = await admin
      .from('assistencias')
      .select('id')
      .eq('dono_id', userIds[0])
      .single()
    assistenciaA = data!.id

    osDeA = createService({
      client: 'Cliente da A',
      equipment: 'Notebook',
      problem: 'Não liga',
    })
    await insertService(donoA, osDeA)
    await insertCatalogService(donoA, catalogoDeA)
    await insertStockPart(donoA, pecaDeA)
  })

  afterAll(async () => {
    // Apagar a conta apaga a assistência e as OS dela (on delete cascade).
    for (const id of userIds) {
      await admin.auth.admin.deleteUser(id)
    }
  })

  test('o dono vê as OS da própria assistência', async () => {
    expect((await loadServices(donoA)).map((service) => service.id)).toEqual([osDeA.id])
  })

  test('outra assistência não vê as OS', async () => {
    expect(await loadServices(donoB)).toEqual([])
  })

  test('outra assistência não altera as OS', async () => {
    await expect(saveService(donoB, { ...osDeA, client: 'Alterado pela B' })).rejects.toThrow(
      'Serviço não encontrado',
    )
    expect((await loadServices(donoA))[0].client).toBe('Cliente da A')
  })

  test('outra assistência não cria OS em nome da primeira', async () => {
    const intrusa = createService({ client: 'Intruso', equipment: 'PC', problem: 'Teste' })
    const { error } = await donoB
      .from('ordens_servico')
      .insert({ ...serviceToRow(intrusa), assistencia_id: assistenciaA })

    expect(error).not.toBeNull()
    expect((await loadServices(donoA)).map((service) => service.client)).toEqual(['Cliente da A'])
  })

  test('cada dono só lê a própria assistência', async () => {
    expect((await loadAgency(donoB)).tradeName).toBe('Assistência B')
    const { data } = await donoB.from('assistencias').select('id')
    expect(data).toHaveLength(1)
  })

  // O banco confere os dígitos do CNPJ mesmo para quem não passa pela tela.
  test('o banco recusa conta com CNPJ de dígito verificador errado', async () => {
    const { data, error } = await admin.auth.admin.createUser({
      email: `teste-cnpj-${Date.now()}@repairhub.test`,
      password,
      email_confirm: true,
      user_metadata: {
        nome_fantasia: 'CNPJ falso',
        razao_social: 'CNPJ falso Ltda',
        cnpj: '11222333000182',
        telefone: '',
      },
    })
    if (data.user) userIds.push(data.user.id)

    expect(error).not.toBeNull()
  })

  test('sem login não dá pra chamar a função que diz a assistência do dono', async () => {
    const anonimo = createClient(url!, anonKey!, noSession)
    const { error } = await anonimo.rpc('minha_assistencia_id')
    expect(error).not.toBeNull()
  })

  test('sem login não lê nada', async () => {
    const anonimo = createClient(url!, anonKey!, noSession)
    const { data: assistencias } = await anonimo.from('assistencias').select('id')
    const { data: ordens } = await anonimo.from('ordens_servico').select('id')
    expect(assistencias).toEqual([])
    expect(ordens).toEqual([])
  })

  // Catálogo, estoque e lojas (migração 0003).
  test('[ISO-02] outra assistência não vê, não altera e não apaga o catálogo', async () => {
    expect((await loadCatalog(donoA)).map((item) => item.id)).toEqual([catalogoDeA.id])
    expect(await loadCatalog(donoB)).toEqual([])
    await expect(saveCatalogService(donoB, { ...catalogoDeA, laborCost: 1 })).rejects.toThrow(
      'Serviço do catálogo não encontrado',
    )
    await expect(deleteCatalogService(donoB, catalogoDeA.id)).rejects.toThrow(
      'Serviço do catálogo não encontrado',
    )
    expect((await loadCatalog(donoA))[0].laborCost).toBe(60)
  })

  test('[ISO-02] outra assistência não cria no catálogo da primeira', async () => {
    const { error } = await donoB.from('catalogo_servicos').insert({
      nome: 'Intruso',
      mao_de_obra: 1,
      assistencia_id: assistenciaA,
    })
    expect(error).not.toBeNull()
  })

  test('[ISO-02] outra assistência não vê, não altera e não apaga o estoque', async () => {
    expect((await loadStock(donoA)).map((part) => part.id)).toEqual([pecaDeA.id])
    expect(await loadStock(donoB)).toEqual([])
    await expect(saveStockPart(donoB, { ...pecaDeA, quantity: 99 })).rejects.toThrow(
      'Peça não encontrada no estoque',
    )
    await expect(deleteStockPart(donoB, pecaDeA.id)).rejects.toThrow('Peça não encontrada no estoque')
    expect((await loadStock(donoA))[0].quantity).toBe(2)
  })

  test('[ISO-02] dono logado lê as ofertas das lojas, mas não altera', async () => {
    expect((await loadOffers(donoB)).length).toBeGreaterThan(0)
    const { data } = await donoB.from('lojas_ofertas').update({ preco: 1 }).neq('preco', 0).select('id')
    expect(data).toEqual([])
  })

  test('[ISO-02] sem login não lê catálogo, estoque nem ofertas', async () => {
    const anonimo = createClient(url!, anonKey!, noSession)
    for (const tabela of ['catalogo_servicos', 'estoque_pecas', 'lojas_ofertas']) {
      const { data } = await anonimo.from(tabela).select('id')
      expect(data ?? []).toEqual([])
    }
  })

  test('[ISO-01] dados de exemplo entram só na assistência de quem carregou', async () => {
    await loadSampleData(donoB)
    expect((await loadCatalog(donoB)).length).toBe(9)
    expect((await loadServices(donoB)).length).toBe(24)
    expect((await loadCatalog(donoA)).map((item) => item.id)).toEqual([catalogoDeA.id])
    expect((await loadServices(donoA)).map((service) => service.id)).toEqual([osDeA.id])
    await expect(loadSampleData(donoB)).rejects.toThrow('Os dados de exemplo já foram carregados')
  })
})
