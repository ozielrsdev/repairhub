import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { MinusIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { bestOffer, createStockPart } from '@repairhub/shared'
import type { StockPart, StoreOffer } from '@repairhub/shared'
import { deleteStockPart, insertStockPart, loadOffers, loadStock, saveStockPart } from '../repository'
import { formatMoney, parseNumber } from '../lib/format'
import { MoneyField } from './CatalogPage'
import ErrorMessage from './ErrorMessage'
import SampleDataButton from './SampleDataButton'

const emptyForm = { name: '', quantity: '', unitCost: '' }

// Estoque de peças do dono e, abaixo, as ofertas das lojas parceiras (simuladas no MVP),
// com as peças em falta no topo e a melhor oferta de cada uma em destaque.
function StockPage({ client }: { client: SupabaseClient }) {
  const [stock, setStock] = useState<StockPart[] | null>(null)
  const [offers, setOffers] = useState<StoreOffer[]>([])
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Recarrega do banco quando o client muda ou depois de salvar (version).
  const [version, setVersion] = useState(0)
  function reload() {
    setVersion((current) => current + 1)
  }

  useEffect(() => {
    let active = true
    Promise.all([loadStock(client), loadOffers(client)])
      .then(([parts, storeOffers]) => {
        if (active) {
          setStock(parts)
          setOffers(storeOffers)
        }
      })
      .catch((loadError: Error) => active && setError(loadError.message))
    return () => {
      active = false
    }
  }, [client, version])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      const part = createStockPart(
        {
          name: form.name,
          quantity: parseNumber(form.quantity),
          unitCost: parseNumber(form.unitCost),
        },
        editingId ?? undefined,
      )
      if (editingId) {
        await saveStockPart(client, part)
      } else {
        await insertStockPart(client, part)
      }
      setForm(emptyForm)
      setEditingId(null)
      setError(null)
      reload()
    } catch (saveError) {
      setError((saveError as Error).message)
    }
  }

  async function changeQuantity(part: StockPart, delta: number) {
    try {
      await saveStockPart(client, createStockPart({ ...part, quantity: part.quantity + delta }, part.id))
      setError(null)
      reload()
    } catch (saveError) {
      setError((saveError as Error).message)
    }
  }

  async function handleDelete(part: StockPart) {
    try {
      await deleteStockPart(client, part.id)
      reload()
    } catch (deleteError) {
      setError((deleteError as Error).message)
    }
  }

  const missing = new Set(
    (stock ?? []).filter((part) => part.quantity === 0).map((part) => part.name.toLocaleLowerCase('pt-BR')),
  )
  const partNames = [...new Set(offers.map((offer) => offer.partName))].sort((a, b) => {
    const aMissing = missing.has(a.toLocaleLowerCase('pt-BR')) ? 0 : 1
    const bMissing = missing.has(b.toLocaleLowerCase('pt-BR')) ? 0 : 1
    return aMissing - bMissing || a.localeCompare(b, 'pt-BR')
  })

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{editingId ? 'Editar peça' : 'Nova peça no estoque'}</CardTitle>
          <CardDescription>O custo é quanto você pagou por unidade.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-wrap items-end gap-4">
            <div className="grid min-w-56 flex-1 gap-2">
              <Label htmlFor="stock-name">Peça *</Label>
              <Input
                id="stock-name"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Ex: SSD 240GB"
              />
            </div>
            <MoneyField id="stock-qty" label="Quantidade *" value={form.quantity} onChange={(quantity) => setForm({ ...form, quantity })} />
            <MoneyField id="stock-cost" label="Custo unitário (R$) *" value={form.unitCost} onChange={(unitCost) => setForm({ ...form, unitCost })} />
            <div className="flex gap-2">
              {editingId && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditingId(null)
                    setForm(emptyForm)
                  }}
                >
                  Cancelar
                </Button>
              )}
              <Button type="submit">{editingId ? 'Salvar peça' : 'Adicionar ao estoque'}</Button>
            </div>
          </form>
          {error && (
            <div className="mt-4">
              <ErrorMessage message={error} />
            </div>
          )}
        </CardContent>
      </Card>

      <section className="grid gap-3">
        <h2 className="text-xl font-semibold tracking-tight">Meu estoque</h2>
        {stock === null ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : stock.length === 0 ? (
          <div className="grid justify-items-start gap-3 rounded-xl border border-dashed p-6">
            <p className="text-sm text-muted-foreground">Nenhuma peça ainda. Cadastre acima ou carregue um exemplo.</p>
            <SampleDataButton client={client} onLoaded={() => reload()} />
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Peça</th>
                  <th className="px-3 py-2 text-center font-medium">Quantidade</th>
                  <th className="px-3 py-2 text-right font-medium">Custo unitário</th>
                  <th className="px-3 py-2">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {stock.map((part) => (
                  <tr key={part.id} className="border-t">
                    <td className="px-3 py-2 font-medium">
                      {part.name}
                      {part.quantity === 0 && (
                        <Badge variant="destructive" className="ml-2">
                          Em falta
                        </Badge>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Tirar uma unidade de ${part.name}`}
                          disabled={part.quantity === 0}
                          onClick={() => void changeQuantity(part, -1)}
                        >
                          <MinusIcon />
                        </Button>
                        <span className="w-8 text-center">{part.quantity}</span>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Somar uma unidade de ${part.name}`}
                          onClick={() => void changeQuantity(part, 1)}
                        >
                          <PlusIcon />
                        </Button>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right">{formatMoney(part.unitCost)}</td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Editar ${part.name}`}
                          onClick={() => {
                            setEditingId(part.id)
                            setForm({ name: part.name, quantity: String(part.quantity), unitCost: String(part.unitCost) })
                          }}
                        >
                          <PencilIcon />
                        </Button>
                        <Button variant="ghost" size="icon-sm" aria-label={`Apagar ${part.name}`} onClick={() => void handleDelete(part)}>
                          <Trash2Icon />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="grid gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Lojas parceiras</h2>
          <p className="text-sm text-muted-foreground">
            Para quando a peça falta no estoque. Lojas de demonstração, com preços fictícios.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {partNames.map((partName) => {
            const best = bestOffer(offers, partName)
            const partOffers = offers.filter((offer) => offer.partName === partName)
            return (
              <Card key={partName} size="sm">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    {partName}
                    {missing.has(partName.toLocaleLowerCase('pt-BR')) && <Badge variant="destructive">Em falta</Badge>}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="grid gap-1 text-sm tabular-nums">
                    {partOffers.map((offer) => (
                      <li
                        key={offer.store}
                        className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 ${offer === best ? 'bg-primary/10' : ''}`}
                      >
                        <span className={offer === best ? 'font-medium' : 'text-muted-foreground'}>{offer.store}</span>
                        <span className="flex items-center gap-2">
                          {offer.promoPrice !== null && (
                            <>
                              <Badge variant="secondary">Promoção</Badge>
                              <s className="text-xs text-muted-foreground">{formatMoney(offer.price)}</s>
                            </>
                          )}
                          <span className={offer === best ? 'font-medium' : ''}>
                            {formatMoney(offer.promoPrice ?? offer.price)}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )
          })}
        </div>
      </section>
    </div>
  )
}

export default StockPage
