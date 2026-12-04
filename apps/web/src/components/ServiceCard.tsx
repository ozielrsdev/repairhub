import type { DragEvent } from 'react'
import { ChevronDownIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { SERVICE_STATUSES, URGENCY_LEVELS } from '@repairhub/shared'
import type { Service, ServiceStatus, Urgency } from '@repairhub/shared'
import { UrgencyBadge, UrgencyLabel } from './ServiceBadges'

interface ServiceCardProps {
  service: Service
  error: string | null
  expanded: boolean
  dragging: boolean
  budgetDraft: string
  onToggleExpanded: () => void
  onBudgetDraftChange: (text: string) => void
  onSaveBudget: (text: string) => void
  onEditDiagnosis: () => void
  onEditServiceDone: () => void
  onStatusChange: (status: ServiceStatus) => void
  onUrgencyChange: (urgency: Urgency) => void
  onDragStart: () => void
  onDragEnd: () => void
}

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

function formatBudget(value: number) {
  return currency.format(value)
}

function StatusSelect({
  status,
  onChange,
  id,
  className,
}: {
  status: ServiceStatus
  onChange: (status: ServiceStatus) => void
  id?: string
  className?: string
}) {
  return (
    <Select value={status} onValueChange={(value) => onChange(value as ServiceStatus)}>
      <SelectTrigger id={id} size="sm" aria-label="Status" className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {SERVICE_STATUSES.map((option) => (
          <SelectItem key={option} value={option}>
            {option}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

// Texto salvo (só leitura) com o botão que abre o modal de edição.
function TextField({
  label,
  text,
  actionLabel,
  highlight = false,
  onEdit,
}: {
  label: string
  text: string
  actionLabel: string
  highlight?: boolean
  onEdit: () => void
}) {
  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium">{label}</span>
      <p className={cn('text-sm break-words whitespace-pre-wrap', !text && 'text-muted-foreground italic')}>
        {text || 'Ainda não preenchido'}
      </p>
      <Button
        variant={highlight ? 'default' : 'secondary'}
        size="sm"
        className="justify-self-start"
        onClick={onEdit}
      >
        {actionLabel}
      </Button>
    </div>
  )
}

// Resumido, o card mostra só cliente, urgência, equipamento e problema; os detalhes mostram o
// diagnóstico e o serviço realizado (editados em modal), o orçamento e a urgência. Com os
// detalhes abertos o card não arrasta, pra não atrapalhar a seleção de texto.
//
// O seletor de status fica no card resumido só em tela de toque, onde não dá pra arrastar.
// Com mouse, o status muda arrastando, e o seletor fica nos detalhes pra quem usa teclado.
function ServiceCard({
  service,
  error,
  expanded,
  dragging,
  budgetDraft,
  onToggleExpanded,
  onBudgetDraftChange,
  onSaveBudget,
  onEditDiagnosis,
  onEditServiceDone,
  onStatusChange,
  onUrgencyChange,
  onDragStart,
  onDragEnd,
}: ServiceCardProps) {
  function handleDragStart(event: DragEvent<HTMLLIElement>) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', service.id)
    onDragStart()
  }

  const budgetId = `budget-${service.id}`
  const urgencyId = `urgency-${service.id}`
  const statusId = `status-${service.id}`

  return (
    <li
      draggable={!expanded}
      onDragStart={handleDragStart}
      onDragEnd={onDragEnd}
      className={cn(
        'transition-opacity',
        !expanded && 'cursor-grab active:cursor-grabbing',
        dragging && 'opacity-40',
      )}
    >
      <Card size="sm" className="gap-3 shadow-xs">
        <CardHeader>
          <div className="flex items-start justify-between gap-2">
            <CardTitle className="text-base leading-snug break-words">{service.client}</CardTitle>
            <UrgencyBadge urgency={service.urgency} />
          </div>
        </CardHeader>

        <CardContent className="grid gap-3">
          <dl className="grid gap-1 text-sm break-words">
            <div>
              <dt className="inline text-muted-foreground">Equipamento: </dt>
              <dd className="inline">{service.equipment}</dd>
            </div>
            <div>
              <dt className="inline text-muted-foreground">Problema: </dt>
              <dd className="inline">{service.problem}</dd>
            </div>
            {service.budget !== null && (
              <div>
                <dt className="inline text-muted-foreground">Orçamento: </dt>
                <dd className="inline">{formatBudget(service.budget)}</dd>
              </div>
            )}
          </dl>

          {expanded && (
            <div className="grid gap-3 border-t pt-3">
              <TextField
                label="Diagnóstico"
                text={service.diagnosis}
                actionLabel={service.diagnosis ? 'Editar diagnóstico' : 'Escrever diagnóstico'}
                onEdit={onEditDiagnosis}
              />

              <div className="grid gap-2">
                <Label htmlFor={budgetId}>Orçamento (R$)</Label>
                <Input
                  id={budgetId}
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  value={budgetDraft}
                  onChange={(event) => onBudgetDraftChange(event.target.value)}
                  placeholder="Ex: 150"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  className="justify-self-start"
                  disabled={budgetDraft === (service.budget === null ? '' : String(service.budget))}
                  onClick={() => onSaveBudget(budgetDraft)}
                >
                  Salvar orçamento
                </Button>
              </div>

              <TextField
                label="Serviço realizado"
                text={service.serviceDone}
                actionLabel={
                  service.status === 'Em manutenção'
                    ? 'Registrar e concluir'
                    : service.serviceDone
                      ? 'Editar serviço realizado'
                      : 'Registrar serviço realizado'
                }
                highlight={service.status === 'Em manutenção'}
                onEdit={onEditServiceDone}
              />

              <div className="grid gap-2">
                <Label htmlFor={urgencyId}>Urgência</Label>
                <Select
                  value={service.urgency}
                  onValueChange={(value) => onUrgencyChange(value as Urgency)}
                >
                  <SelectTrigger id={urgencyId} size="sm" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {URGENCY_LEVELS.map((level) => (
                      <SelectItem key={level} value={level}>
                        <UrgencyLabel urgency={level} />
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2 pointer-coarse:hidden">
                <Label htmlFor={statusId}>Status</Label>
                <StatusSelect
                  id={statusId}
                  status={service.status}
                  onChange={onStatusChange}
                  className="w-full"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <StatusSelect
              status={service.status}
              onChange={onStatusChange}
              className="hidden min-w-36 pointer-coarse:flex"
            />

            <Button
              variant="ghost"
              size="sm"
              aria-expanded={expanded}
              onClick={onToggleExpanded}
              className="text-primary hover:text-primary"
            >
              {expanded ? 'Fechar detalhes' : 'Ver detalhes'}
              <ChevronDownIcon
                data-icon="inline-end"
                className={cn('transition-transform', expanded && 'rotate-180')}
              />
            </Button>
          </div>

          {error && (
            <p
              className="form-error rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              {error}
            </p>
          )}
        </CardContent>
      </Card>
    </li>
  )
}

export default ServiceCard
