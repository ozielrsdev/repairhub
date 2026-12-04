import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { PencilIcon, Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createCatalogService, servicePrice, suggestedPrice, validateTaxPercent } from '@repairhub/shared'
import type { CatalogService } from '@repairhub/shared'
import {
  deleteCatalogService,
  insertCatalogService,
  loadAgency,
  loadCatalog,
  saveCatalogService,
  saveTaxPercent,
} from '../repository'
import { formatMoney, parseNumber } from '../lib/format'
import ErrorMessage from './ErrorMessage'
import SampleDataButton from './SampleDataButton'

const emptyForm = { name: '', laborCost: '', suppliesCost: '', marginPercent: '', fixedPrice: '' }

// Catálogo de serviços da assistência: preço sugerido pela conta (mão de obra + insumos,
// margem e imposto) ou preço fixo definido pelo dono. A conta fica em services.ts.
function CatalogPage({ client }: { client: SupabaseClient }) {
  const [catalog, setCatalog] = useState<CatalogService[] | null>(null)
  const [taxPercent, setTaxPercent] = useState(0)
  const [taxDraft, setTaxDraft] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [taxError, setTaxError] = useState<string | null>(null)

  // Recarrega do banco quando o client muda ou depois de salvar (version).
  const [version, setVersion] = useState(0)
  function reload() {
    setVersion((current) => current + 1)
  }

  useEffect(() => {
    let active = true
    Promise.all([loadCatalog(client), loadAgency(client)])
      .then(([items, agency]) => {
        if (active) {
          setCatalog(items)
          setTaxPercent(agency.taxPercent)
          setTaxDraft(String(agency.taxPercent))
        }
      })
      .catch((loadError: Error) => active && setError(loadError.message))
    return () => {
      active = false
    }
  }, [client, version])

  async function handleSaveTax() {
    try {
      const value = validateTaxPercent(parseNumber(taxDraft))
      await saveTaxPercent(client, value)
      setTaxPercent(value)
      setTaxError(null)
    } catch (saveError) {
      setTaxError((saveError as Error).message)
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      const service = createCatalogService(
        {
          name: form.name,
          laborCost: parseNumber(form.laborCost),
          suppliesCost: form.suppliesCost.trim() === '' ? 0 : parseNumber(form.suppliesCost),
          marginPercent: form.marginPercent.trim() === '' ? 0 : parseNumber(form.marginPercent),
          fixedPrice: form.fixedPrice.trim() === '' ? null : parseNumber(form.fixedPrice),
        },
        editingId ?? undefined,
      )
      if (editingId) {
        await saveCatalogService(client, service)
      } else {
        await insertCatalogService(client, service)
      }
      setForm(emptyForm)
      setEditingId(null)
      setError(null)
      reload()
    } catch (saveError) {
      setError((saveError as Error).message)
    }
  }

  function startEditing(service: CatalogService) {
    setEditingId(service.id)
    setForm({
      name: service.name,
      laborCost: String(service.laborCost),
      suppliesCost: String(service.suppliesCost),
      marginPercent: String(service.marginPercent),
      fixedPrice: service.fixedPrice === null ? '' : String(service.fixedPrice),
    })
  }

  async function handleDelete(service: CatalogService) {
    try {
      await deleteCatalogService(client, service.id)
      reload()
    } catch (deleteError) {
      setError((deleteError as Error).message)
    }
  }

  // Prévia do preço enquanto o dono digita. Valor inválido não mostra prévia.
  const preview = (() => {
    try {
      const draft = createCatalogService({
        name: form.name || 'prévia',
        laborCost: parseNumber(form.laborCost),
        suppliesCost: form.suppliesCost.trim() === '' ? 0 : parseNumber(form.suppliesCost),
        marginPercent: form.marginPercent.trim() === '' ? 0 : parseNumber(form.marginPercent),
      })
      return suggestedPrice(draft, taxPercent)
    } catch {
      return null
    }
  })()

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Imposto</CardTitle>
          <CardDescription>
            Percentual sobre o valor cobrado (ex.: Simples Nacional). Entra no preço sugerido e no lucro.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="grid gap-2">
            <Label htmlFor="tax">Imposto (%)</Label>
            <Input
              id="tax"
              inputMode="decimal"
              value={taxDraft}
              onChange={(event) => setTaxDraft(event.target.value)}
              className="w-28"
            />
          </div>
          <Button variant="secondary" onClick={() => void handleSaveTax()} disabled={taxDraft === String(taxPercent)}>
            Salvar imposto
          </Button>
          {taxError && <ErrorMessage message={taxError} />}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{editingId ? 'Editar serviço' : 'Novo serviço no catálogo'}</CardTitle>
          <CardDescription>
            Deixe o preço fixo em branco para usar o preço sugerido pela conta.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void handleSubmit(event)} className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <Field id="cat-name" label="Serviço *" className="lg:col-span-2">
                <Input
                  id="cat-name"
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  placeholder="Ex: Limpeza interna"
                />
              </Field>
              <MoneyField id="cat-labor" label="Mão de obra (R$) *" value={form.laborCost} onChange={(laborCost) => setForm({ ...form, laborCost })} />
              <MoneyField id="cat-supplies" label="Insumos (R$)" value={form.suppliesCost} onChange={(suppliesCost) => setForm({ ...form, suppliesCost })} placeholder="Ex: pasta térmica" />
              <MoneyField id="cat-margin" label="Margem (%)" value={form.marginPercent} onChange={(marginPercent) => setForm({ ...form, marginPercent })} />
            </div>
            <div className="flex flex-wrap items-end gap-4">
              <MoneyField id="cat-fixed" label="Preço fixo (R$)" value={form.fixedPrice} onChange={(fixedPrice) => setForm({ ...form, fixedPrice })} placeholder="Opcional" />
              <p className="pb-2 text-sm text-muted-foreground">
                Preço sugerido:{' '}
                <span className="font-medium text-foreground tabular-nums">
                  {preview === null ? '—' : formatMoney(preview)}
                </span>
              </p>
              <div className="ml-auto flex gap-2">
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
                <Button type="submit">{editingId ? 'Salvar serviço' : 'Adicionar ao catálogo'}</Button>
              </div>
            </div>
            {error && <ErrorMessage message={error} />}
          </form>
        </CardContent>
      </Card>

      <section className="grid gap-3">
        <h2 className="text-xl font-semibold tracking-tight">Serviços do catálogo</h2>
        {catalog === null ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : catalog.length === 0 ? (
          <div className="grid justify-items-start gap-3 rounded-xl border border-dashed p-6">
            <p className="text-sm text-muted-foreground">
              Nenhum serviço ainda. Cadastre acima ou carregue um exemplo de assistência de informática.
            </p>
            <SampleDataButton client={client} onLoaded={() => reload()} />
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Serviço</th>
                  <th className="px-3 py-2 text-right font-medium">Mão de obra</th>
                  <th className="px-3 py-2 text-right font-medium">Insumos</th>
                  <th className="px-3 py-2 text-right font-medium">Margem</th>
                  <th className="px-3 py-2 text-right font-medium">Sugerido</th>
                  <th className="px-3 py-2 text-right font-medium">Cobrado</th>
                  <th className="px-3 py-2">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {catalog.map((service) => (
                  <tr key={service.id} className="border-t">
                    <td className="px-3 py-2 font-medium">{service.name}</td>
                    <td className="px-3 py-2 text-right">{formatMoney(service.laborCost)}</td>
                    <td className="px-3 py-2 text-right">{formatMoney(service.suppliesCost)}</td>
                    <td className="px-3 py-2 text-right">{service.marginPercent}%</td>
                    <td className="px-3 py-2 text-right text-muted-foreground">
                      {formatMoney(suggestedPrice(service, taxPercent))}
                    </td>
                    <td className="px-3 py-2 text-right font-medium">
                      {formatMoney(servicePrice(service, taxPercent))}
                      {service.fixedPrice !== null && (
                        <span className="ml-1 text-xs font-normal text-muted-foreground">(fixo)</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon-sm" aria-label={`Editar ${service.name}`} onClick={() => startEditing(service)}>
                          <PencilIcon />
                        </Button>
                        <Button variant="ghost" size="icon-sm" aria-label={`Apagar ${service.name}`} onClick={() => void handleDelete(service)}>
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
    </div>
  )
}

function Field({
  id,
  label,
  className,
  children,
}: {
  id: string
  label: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={`grid gap-2 ${className ?? ''}`}>
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  )
}

export function MoneyField({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
}) {
  return (
    <Field id={id} label={label}>
      <Input
        id={id}
        inputMode="decimal"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder ?? '0'}
        className="tabular-nums"
      />
    </Field>
  )
}

export default CatalogPage
