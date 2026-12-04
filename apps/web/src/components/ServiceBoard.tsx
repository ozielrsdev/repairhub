import { useState } from 'react'
import type { DragEvent } from 'react'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { SERVICE_STATUSES, allowedStatuses, countByStatus, sortByUrgency } from '@repairhub/shared'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { BudgetItem, Service, ServiceStatus, Urgency } from '@repairhub/shared'
import { StatusBadge } from './ServiceBadges'
import ServiceCard from './ServiceCard'
import TextDialog from './TextDialog'
import BudgetDialog from './BudgetDialog'
import type { BudgetPrefill } from './BudgetDialog'
import { suggestBudget } from '../lib/ia'

interface ServiceBoardProps {
  client: SupabaseClient
  services: Service[]
  budgetItems: Record<string, BudgetItem[]>
  taxPercent: number
  onStatusChange: (id: string, status: ServiceStatus) => Promise<string | null>
  onDiagnosisChange: (id: string, diagnosis: string) => Promise<string | null>
  onServiceDoneChange: (id: string, serviceDone: string) => Promise<string | null>
  onUrgencyChange: (id: string, urgency: Urgency) => Promise<string | null>
  onBudgetSave: (id: string, items: BudgetItem[]) => Promise<string | null>
}

// Campo aberto no modal. `thenStatus` é o status que a pessoa tentou e que depende do campo.
interface Editing {
  id: string
  field: 'diagnosis' | 'serviceDone'
  thenStatus?: ServiceStatus
}

// OS com o orçamento aberto. `thenStatus` é o status que a pessoa tentou e que depende dele.
// `prefill` é a sugestão da IA já pronta (pedida ao salvar o diagnóstico).
interface BudgetEditing {
  id: string
  thenStatus?: ServiceStatus
  prefill?: BudgetPrefill
}

// O estado dos cards fica aqui, e não em cada card, porque o card é recriado quando muda
// de coluna: assim o orçamento não salvo e os detalhes abertos sobrevivem à mudança de status.
function ServiceBoard({
  client,
  services,
  budgetItems,
  taxPercent,
  onStatusChange,
  onDiagnosisChange,
  onServiceDoneChange,
  onUrgencyChange,
  onBudgetSave,
}: ServiceBoardProps) {
  const [errors, setErrors] = useState<Record<string, string | null>>({})
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [budgetFor, setBudgetFor] = useState<BudgetEditing | null>(null)

  const draggingService = services.find((service) => service.id === draggingId)
  const dropTargets = draggingService ? allowedStatuses(draggingService) : []
  const counts = countByStatus(services)

  // Se falta o texto que o novo status exige, abre o modal dele em vez de mostrar o erro.
  // Salvar o serviço realizado de um serviço Em manutenção já conclui (updateServiceDone).
  async function handleStatusChange(id: string, status: ServiceStatus) {
    const service = services.find((item) => item.id === id)
    if (service?.status === 'Em análise' && status === 'Em manutenção' && !service.diagnosis.trim()) {
      setEditing({ id, field: 'diagnosis', thenStatus: status })
      return
    }
    if (service?.status === 'Em análise' && status === 'Em manutenção' && service.budget === null) {
      setBudgetFor({ id, thenStatus: status })
      return
    }
    if (service?.status === 'Em manutenção' && status === 'Concluído' && !service.serviceDone.trim()) {
      setEditing({ id, field: 'serviceDone' })
      return
    }
    await applyStatusChange(id, status)
  }

  async function applyStatusChange(id: string, status: ServiceStatus) {
    const result = await onStatusChange(id, status)
    setErrors((current) => ({ ...current, [id]: result }))

    // Abre os detalhes pra pessoa ver o campo que falta preencher.
    if (result) {
      setExpanded((current) => ({ ...current, [id]: true }))
    }
  }

  // Erro de validação fica no modal. Depois de salvar, tenta o status que estava pendente;
  // se ainda faltar algo (ex.: orçamento), o erro aparece no card.
  async function handleSaveText(text: string): Promise<string | null> {
    if (!editing) {
      return null
    }
    const { id, field, thenStatus } = editing
    const result =
      field === 'diagnosis' ? await onDiagnosisChange(id, text) : await onServiceDoneChange(id, text)
    if (result) {
      return result
    }

    setErrors((current) => ({ ...current, [id]: null }))
    if (thenStatus) {
      // Em manutenção também exige orçamento: abre o modal dele antes de mudar o status.
      // A IA já monta a sugestão aqui, enquanto o modal do diagnóstico mostra "Salvando…",
      // e o orçamento abre pronto. Falha da IA não trava: o orçamento abre vazio com o erro.
      if (services.find((service) => service.id === id)?.budget === null) {
        const prefill = await suggestBudget(client, id).catch((error: Error) => ({ erro: error.message }))
        setBudgetFor({ id, thenStatus, prefill })
      } else {
        await applyStatusChange(id, thenStatus)
      }
    }
    return null
  }

  async function handleSaveBudget(items: BudgetItem[]): Promise<string | null> {
    if (!budgetFor) {
      return null
    }
    const { id, thenStatus } = budgetFor
    const result = await onBudgetSave(id, items)
    if (result) {
      return result
    }
    setErrors((current) => ({ ...current, [id]: null }))
    if (thenStatus) {
      await applyStatusChange(id, thenStatus)
    }
    return null
  }

  const editingService = editing ? services.find((service) => service.id === editing.id) : undefined

  async function handleUrgencyChange(id: string, urgency: Urgency) {
    const result = await onUrgencyChange(id, urgency)
    setErrors((current) => ({ ...current, [id]: result }))
  }

  function handleDragOver(event: DragEvent<HTMLElement>, status: ServiceStatus) {
    // Aceita soltar em qualquer outra coluna: se a regra não deixar, o card fica onde
    // estava e a mensagem de erro aparece nele.
    if (draggingService && draggingService.status !== status) {
      event.preventDefault()
    }
  }

  function handleDrop(event: DragEvent<HTMLElement>, status: ServiceStatus) {
    event.preventDefault()
    if (draggingId) {
      void handleStatusChange(draggingId, status)
    }
    setDraggingId(null)
  }

  // Durante o arraste: borda tracejada onde dá pra soltar, apagada onde não dá.
  function dropState(status: ServiceStatus): 'allowed' | 'blocked' | null {
    if (!draggingService || draggingService.status === status) {
      return null
    }
    return dropTargets.includes(status) ? 'allowed' : 'blocked'
  }

  return (
    <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {SERVICE_STATUSES.map((status) => {
        const columnServices = sortByUrgency(services.filter((service) => service.status === status))
        const drop = dropState(status)

        return (
          <section
            key={status}
            aria-label={status}
            data-drop={drop ?? undefined}
            className={cn(
              'grid content-start gap-3 rounded-xl border-2 border-transparent bg-muted/60 p-3 transition-all sm:min-h-40',
              drop === 'allowed' && 'border-dashed border-primary bg-primary/5',
              drop === 'blocked' && 'opacity-40',
            )}
            onDragOver={(event) => handleDragOver(event, status)}
            onDrop={(event) => handleDrop(event, status)}
          >
            <header className="flex items-center justify-between">
              <StatusBadge status={status} />
              <Badge variant="secondary" className="tabular-nums" aria-label="Quantidade de serviços">
                {counts[status]}
              </Badge>
            </header>

            {columnServices.length === 0 ? (
              <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
                Nenhum serviço
              </p>
            ) : (
              <ul className="grid gap-3">
                {columnServices.map((service) => (
                  <ServiceCard
                    key={service.id}
                    service={service}
                    error={errors[service.id] ?? null}
                    expanded={expanded[service.id] ?? false}
                    dragging={service.id === draggingId}
                    onToggleExpanded={() =>
                      setExpanded((current) => ({ ...current, [service.id]: !current[service.id] }))
                    }
                    onEditBudget={() => setBudgetFor({ id: service.id })}
                    onEditDiagnosis={() => setEditing({ id: service.id, field: 'diagnosis' })}
                    onEditServiceDone={() => setEditing({ id: service.id, field: 'serviceDone' })}
                    onStatusChange={(newStatus) => handleStatusChange(service.id, newStatus)}
                    onUrgencyChange={(urgency) => handleUrgencyChange(service.id, urgency)}
                    onDragStart={() => setDraggingId(service.id)}
                    onDragEnd={() => setDraggingId(null)}
                  />
                ))}
              </ul>
            )}
          </section>
        )
      })}

      <BudgetDialog
        client={client}
        service={budgetFor ? services.find((service) => service.id === budgetFor.id) : undefined}
        initialItems={budgetFor ? (budgetItems[budgetFor.id] ?? []) : []}
        prefill={budgetFor?.prefill}
        taxPercent={taxPercent}
        saveLabel={budgetFor?.thenStatus ? 'Salvar e colocar Em manutenção' : 'Salvar orçamento'}
        onSave={handleSaveBudget}
        onClose={() => setBudgetFor(null)}
      />

      <TextDialog
        open={editingService !== undefined}
        onClose={() => setEditing(null)}
        onSave={handleSaveText}
        {...(editing?.field === 'serviceDone'
          ? {
              title: 'Serviço realizado',
              description: `${editingService?.client ?? ''} · ${editingService?.equipment ?? ''}`,
              label: 'O que foi feito',
              placeholder: 'Ex: Troca do HD por SSD',
              initialText: editingService?.serviceDone ?? '',
              saveLabel: editingService?.status === 'Em manutenção' ? 'Salvar e concluir' : 'Salvar',
            }
          : {
              title: 'Diagnóstico',
              description: `${editingService?.client ?? ''} · ${editingService?.equipment ?? ''}`,
              label: 'O que o aparelho tem',
              placeholder: 'Ex: Fonte queimada, precisa trocar',
              initialText: editingService?.diagnosis ?? '',
              saveLabel: editing?.thenStatus ? 'Salvar e colocar Em manutenção' : 'Salvar',
            })}
      />
    </div>
  )
}

export default ServiceBoard
