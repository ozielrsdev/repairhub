import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { PlusIcon, SparklesIcon, XIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { calculateBudget, choosePartSource, servicePrice } from '@repairhub/shared'
import type { BudgetItem, CatalogService, Service, StockPart, StoreOffer } from '@repairhub/shared'
import { loadCatalog, loadOffers, loadStock } from '../repository'
import { formatMoney, parseNumber } from '../lib/format'
import { suggestBudget } from '../lib/ia'
import type { BudgetSuggestion } from '../lib/ia'

// Sugestão da IA pedida antes de abrir o modal, ou o erro dela.
export type BudgetPrefill = BudgetSuggestion | { erro: string }
import ErrorMessage from './ErrorMessage'

interface BudgetDialogProps {
  client: SupabaseClient
  service: Service | undefined
  initialItems: BudgetItem[]
  prefill?: BudgetPrefill
  taxPercent: number
  saveLabel: string
  // Devolve a mensagem de erro, ou null se salvou. Com erro, o modal continua aberto.
  onSave: (items: BudgetItem[]) => Promise<string | null>
  onClose: () => void
}

// Monta o orçamento da OS: marca serviços do catálogo e adiciona peças (do estoque ou, se
// faltar, da melhor oferta das lojas). Toda conta vem de services.ts, recalculada na hora.
function BudgetDialog({ service, onClose, ...props }: BudgetDialogProps) {
  return (
    <Dialog open={service !== undefined} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        {service && <BudgetForm key={service.id} service={service} onClose={onClose} {...props} />}
      </DialogContent>
    </Dialog>
  )
}

function BudgetForm({
  client,
  service,
  initialItems,
  prefill,
  taxPercent,
  saveLabel,
  onSave,
  onClose,
}: Omit<BudgetDialogProps, 'service'> & { service: Service }) {
  const [catalog, setCatalog] = useState<CatalogService[] | null>(null)
  const [stock, setStock] = useState<StockPart[]>([])
  const [offers, setOffers] = useState<StoreOffer[]>([])
  const [items, setItems] = useState<BudgetItem[]>(prefill && 'items' in prefill ? prefill.items : initialItems)
  const [partName, setPartName] = useState('')
  const [partQuantity, setPartQuantity] = useState('1')
  const [error, setError] = useState<string | null>(prefill && 'erro' in prefill ? prefill.erro : null)
  const [saving, setSaving] = useState(false)
  const [suggesting, setSuggesting] = useState(false)
  const [justificativa, setJustificativa] = useState<string | null>(
    prefill && 'justificativa' in prefill ? prefill.justificativa : null,
  )
  // Vira true quando o dono mexe nos itens; aí a sugestão automática não sobrescreve.
  const touched = useRef(false)

  // Orçamento novo com diagnóstico: a IA sugere sozinha ao abrir. Editar um salvo não gasta
  // tokens, e com `prefill` a sugestão (ou o erro) já veio pronta.
  const autoSuggest = useEffectEvent((loadedCatalog: CatalogService[], isActive: () => boolean) => {
    if (!prefill && initialItems.length === 0 && service.diagnosis && loadedCatalog.length > 0) {
      void runSuggestion(isActive, false)
    }
  })

  useEffect(() => {
    let active = true
    Promise.all([loadCatalog(client), loadStock(client), loadOffers(client)])
      .then(([loadedCatalog, loadedStock, loadedOffers]) => {
        if (active) {
          setCatalog(loadedCatalog)
          setStock(loadedStock)
          setOffers(loadedOffers)
          autoSuggest(loadedCatalog, () => active)
        }
      })
      .catch((loadError: Error) => active && setError(loadError.message))
    return () => {
      active = false
    }
  }, [client])

  const serviceItems = items.filter((item) => item.kind === 'service')
  const partItems = items.filter((item) => item.kind === 'part')
  const partNames = [...new Set([...stock.map((part) => part.name), ...offers.map((offer) => offer.partName)])].sort(
    (a, b) => a.localeCompare(b, 'pt-BR'),
  )

  function toggleService(catalogService: CatalogService, checked: boolean) {
    touched.current = true
    setItems((current) =>
      checked
        ? [
            ...current,
            {
              kind: 'service',
              name: catalogService.name,
              price: servicePrice(catalogService, taxPercent),
              suppliesCost: catalogService.suppliesCost,
            },
          ]
        : current.filter((item) => !(item.kind === 'service' && item.name === catalogService.name)),
    )
  }

  function addPart() {
    try {
      const part = choosePartSource(partName, parseNumber(partQuantity), stock, offers)
      touched.current = true
      setItems((current) => [...current.filter((item) => !(item.kind === 'part' && item.name === part.name)), part])
      setPartName('')
      setPartQuantity('1')
      setError(null)
    } catch (partError) {
      setError((partError as Error).message)
    }
  }

  // A IA escolhe os itens pelo diagnóstico; o dono confere nas caixas e ajusta sem gastar tokens.
  // replace=false (automática): se o dono já mexeu, a resposta é ignorada. Modal fechado também.
  async function runSuggestion(isActive: () => boolean, replace: boolean) {
    setSuggesting(true)
    setError(null)
    try {
      const suggestion = await suggestBudget(client, service.id)
      if (!isActive() || (!replace && touched.current)) return
      setItems(suggestion.items)
      setJustificativa(suggestion.justificativa)
    } catch (suggestError) {
      if (isActive()) setError((suggestError as Error).message)
    } finally {
      if (isActive()) setSuggesting(false)
    }
  }

  async function handleSave() {
    setSaving(true)
    const result = await onSave(items)
    setSaving(false)
    if (result) {
      setError(result)
    } else {
      onClose()
    }
  }

  const summary = items.length > 0 ? calculateBudget(items, taxPercent) : null

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>Orçamento</DialogTitle>
        <DialogDescription>
          {service.client} · {service.equipment}
          {service.diagnosis && <> · {service.diagnosis}</>}
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-2 rounded-lg border border-dashed p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {!service.diagnosis
              ? 'Escreva o diagnóstico para pedir uma sugestão.'
              : suggesting
                ? 'A IA está montando o orçamento…'
                : 'A IA lê o diagnóstico e marca os itens. Você confere.'}
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void runSuggestion(() => true, true)}
            disabled={suggesting || !service.diagnosis || catalog === null || catalog.length === 0}
          >
            <SparklesIcon data-icon="inline-start" />
            {suggesting ? 'Pensando…' : justificativa ? 'Sugerir de novo' : 'Sugerir com IA'}
          </Button>
        </div>
        {justificativa && (
          <p className="text-sm" role="status">
            <span className="font-medium">Sugestão da IA: </span>
            {justificativa}
          </p>
        )}
      </div>

      <section className="grid gap-2">
        <h3 className="text-sm font-medium">Serviços do catálogo</h3>
        {catalog === null ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : catalog.length === 0 ? (
          <p className="text-sm text-muted-foreground">Cadastre serviços na aba Catálogo.</p>
        ) : (
          <ul className="grid gap-1 sm:grid-cols-2">
            {catalog.map((catalogService) => {
              const checked = serviceItems.some((item) => item.name === catalogService.name)
              const inputId = `budget-service-${catalogService.id}`
              return (
                <li key={catalogService.id}>
                  <label
                    htmlFor={inputId}
                    className="flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm has-checked:border-primary has-checked:bg-primary/5"
                  >
                    <input
                      id={inputId}
                      type="checkbox"
                      checked={checked}
                      onChange={(event) => toggleService(catalogService, event.target.checked)}
                      className="size-4 accent-primary"
                    />
                    <span className="flex-1">{catalogService.name}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {formatMoney(servicePrice(catalogService, taxPercent))}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="grid gap-2">
        <h3 className="text-sm font-medium">Peças</h3>
        {partItems.length > 0 && (
          <ul className="grid gap-1">
            {partItems.map((part) => (
              <li key={part.name} className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm">
                <span className="flex-1">
                  {part.quantity}× {part.name}
                </span>
                {part.source === 'estoque' ? (
                  <Badge variant="secondary">Do estoque</Badge>
                ) : (
                  <Badge variant="outline">Comprar na {part.store}</Badge>
                )}
                <span className="tabular-nums">{formatMoney(part.unitCost * part.quantity)}</span>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Tirar ${part.name}`}
                  onClick={() => {
                    touched.current = true
                    setItems((current) => current.filter((item) => item !== part))
                  }}
                >
                  <XIcon />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <div className="grid min-w-48 flex-1 gap-1">
            <Label htmlFor="budget-part">Peça</Label>
            <Select value={partName} onValueChange={setPartName}>
              <SelectTrigger id="budget-part" className="w-full">
                <SelectValue placeholder="Escolha a peça" />
              </SelectTrigger>
              <SelectContent>
                {partNames.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid w-20 gap-1">
            <Label htmlFor="budget-qty">Qtd.</Label>
            <Input
              id="budget-qty"
              inputMode="numeric"
              value={partQuantity}
              onChange={(event) => setPartQuantity(event.target.value)}
            />
          </div>
          <Button variant="secondary" onClick={addPart} disabled={!partName}>
            <PlusIcon data-icon="inline-start" />
            Adicionar
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Usa o seu estoque primeiro. Se faltar, escolhe a loja com o menor preço (promoção inclusa).
        </p>
      </section>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-lg bg-muted/60 p-3 text-sm tabular-nums sm:grid-cols-4">
        <SummaryValue label="Total para o cliente" value={summary?.total} strong />
        <SummaryValue label="Custos (insumos e peças)" value={summary?.costs} />
        <SummaryValue label={`Imposto (${taxPercent}%)`} value={summary?.tax} />
        <SummaryValue label="Seu lucro" value={summary?.profit} strong />
      </dl>

      {error && <ErrorMessage message={error} />}

      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Cancelar
          </Button>
        </DialogClose>
        <Button onClick={() => void handleSave()} disabled={saving || items.length === 0}>
          {saving ? 'Salvando…' : saveLabel}
        </Button>
      </DialogFooter>
    </div>
  )
}

function SummaryValue({ label, value, strong = false }: { label: string; value?: number; strong?: boolean }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={strong ? 'text-base font-semibold' : ''}>{value === undefined ? '—' : formatMoney(value)}</dd>
    </div>
  )
}

export default BudgetDialog
