import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { DatabaseIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { loadSampleData } from '../repository'
import ErrorMessage from './ErrorMessage'

// Carrega catálogo, estoque e OS concluídas de exemplo (função carregar_dados_exemplo).
function SampleDataButton({ client, onLoaded }: { client: SupabaseClient; onLoaded: () => void }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleClick() {
    setLoading(true)
    try {
      await loadSampleData(client)
      setError(null)
      onLoaded()
    } catch (loadError) {
      setError((loadError as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="grid justify-items-start gap-2">
      <Button variant="secondary" onClick={() => void handleClick()} disabled={loading}>
        <DatabaseIcon data-icon="inline-start" />
        {loading ? 'Carregando…' : 'Carregar dados de exemplo'}
      </Button>
      {error && <ErrorMessage message={error} />}
    </div>
  )
}

export default SampleDataButton
