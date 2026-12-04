import { useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { LogOutIcon } from 'lucide-react'
import ServiceForm from './ServiceForm'
import ServiceBoard from './ServiceBoard'
import CatalogPage from './CatalogPage'
import StockPage from './StockPage'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { signOut } from '../auth'
import { insertService, loadAgency, loadServices, saveService } from '../repository'
import type { Agency } from '../repository'
import {
  changeStatus,
  createService,
  filterByClient,
  updateBudget,
  updateDiagnosis,
  updateServiceDone,
  updateUrgency,
} from '@repairhub/shared'
import type { NewServiceInput, Service, ServiceStatus, Urgency } from '@repairhub/shared'

const PAGES = [
  { id: 'servicos', label: 'Serviços' },
  { id: 'catalogo', label: 'Catálogo' },
  { id: 'estoque', label: 'Estoque e lojas' },
] as const

type Page = (typeof PAGES)[number]['id']

interface WorkspaceProps {
  client: SupabaseClient
}

// O quadro da assistência do dono logado. Cada mudança passa primeiro pela regra de
// src/services.ts e só aparece na tela depois de salva no banco. Os handlers devolvem a
// mensagem de erro da regra violada (ou do banco), ou null se deu certo.
function Workspace({ client }: WorkspaceProps) {
  const [agency, setAgency] = useState<Agency | null>(null)
  const [services, setServices] = useState<Service[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [clientQuery, setClientQuery] = useState('')
  const [page, setPage] = useState<Page>('servicos')
  // Última lista salva. Duas mudanças seguidas (ex.: diagnóstico e depois status) leem
  // daqui, porque o estado do React só atualiza no próximo render.
  const latestServices = useRef<Service[]>([])

  useEffect(() => {
    let active = true

    Promise.all([loadAgency(client), loadServices(client)])
      .then(([loadedAgency, loadedServices]) => {
        if (active) {
          setAgency(loadedAgency)
          latestServices.current = loadedServices
          setServices(loadedServices)
        }
      })
      .catch((error: Error) => {
        if (active) {
          setLoadError(error.message)
        }
      })

    return () => {
      active = false
    }
  }, [client])

  const visibleServices = filterByClient(services, clientQuery)

  async function handleAddService(input: NewServiceInput): Promise<string | null> {
    try {
      const service = createService(input)
      await insertService(client, service)
      latestServices.current = [...latestServices.current, service]
      setServices(latestServices.current)
      return null
    } catch (error) {
      return (error as Error).message
    }
  }

  async function updateService(
    id: string,
    update: (service: Service) => Service,
  ): Promise<string | null> {
    const service = latestServices.current.find((item) => item.id === id)
    if (!service) {
      return 'Serviço não encontrado'
    }

    try {
      const updated = update(service)
      await saveService(client, updated)
      latestServices.current = latestServices.current.map((item) => (item.id === id ? updated : item))
      setServices(latestServices.current)
      return null
    } catch (error) {
      return (error as Error).message
    }
  }

  function handleStatusChange(id: string, status: ServiceStatus) {
    return updateService(id, (service) => changeStatus(service, status))
  }

  function handleDiagnosisChange(id: string, diagnosis: string) {
    return updateService(id, (service) => updateDiagnosis(service, diagnosis))
  }

  function handleServiceDoneChange(id: string, serviceDone: string) {
    return updateService(id, (service) => updateServiceDone(service, serviceDone))
  }

  function handleBudgetChange(id: string, budget: number) {
    return updateService(id, (service) => updateBudget(service, budget))
  }

  function handleUrgencyChange(id: string, urgency: Urgency) {
    return updateService(id, (service) => updateUrgency(service, urgency))
  }

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">RepairHub</h1>
          <p className="text-muted-foreground">{agency?.tradeName ?? 'Carregando…'}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void signOut(client)}>
          <LogOutIcon data-icon="inline-start" />
          Sair
        </Button>
      </header>

      <nav aria-label="Seções" className="-mt-4 flex gap-1 overflow-x-auto overflow-y-hidden border-b">
        {PAGES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={page === item.id ? 'page' : undefined}
            onClick={() => setPage(item.id)}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors',
              page === item.id
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {loadError ? (
        <p
          className="form-error rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          role="alert"
        >
          {loadError}
        </p>
      ) : page === 'catalogo' ? (
        <main className="flex-1">
          <CatalogPage client={client} />
        </main>
      ) : page === 'estoque' ? (
        <main className="flex-1">
          <StockPage client={client} />
        </main>
      ) : (
        <main className="flex flex-1 flex-col gap-10">
          <ServiceForm onAddService={handleAddService} />

          <section className="grid gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold tracking-tight">Quadro de serviços</h2>
              <Input
                type="search"
                aria-label="Buscar por cliente"
                placeholder="Buscar por cliente"
                value={clientQuery}
                onChange={(event) => setClientQuery(event.target.value)}
                className="w-full sm:w-64"
              />
            </div>
            {/* Busca vazia devolve todos (regra do filterByClient), então lista vazia aqui
                só acontece quando a busca não achou ninguém. */}
            {services.length > 0 && visibleServices.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Nenhum serviço encontrado para "{clientQuery}".
              </p>
            )}
            <ServiceBoard
              services={visibleServices}
              onStatusChange={handleStatusChange}
              onDiagnosisChange={handleDiagnosisChange}
              onServiceDoneChange={handleServiceDoneChange}
              onUrgencyChange={handleUrgencyChange}
              onBudgetChange={handleBudgetChange}
            />
          </section>
        </main>
      )}
    </>
  )
}

export default Workspace
