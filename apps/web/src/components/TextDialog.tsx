import { useState } from 'react'
import type { FormEvent } from 'react'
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
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

interface TextDialogProps {
  open: boolean
  title: string
  description: string
  label: string
  placeholder: string
  initialText: string
  saveLabel: string
  // Devolve a mensagem de erro, ou null se salvou. Com erro, o modal continua aberto.
  onSave: (text: string) => Promise<string | null>
  onClose: () => void
}

// Modal com um campo de texto, usado pelo diagnóstico e pelo serviço realizado.
function TextDialog({ open, onClose, ...props }: TextDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-lg">
        {/* Remonta a cada abertura, pra começar com o texto salvo e sem erro antigo. */}
        {open && <TextDialogForm {...props} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}

function TextDialogForm({
  title,
  description,
  label,
  placeholder,
  initialText,
  saveLabel,
  onSave,
  onClose,
}: Omit<TextDialogProps, 'open'>) {
  const [text, setText] = useState(initialText)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    const result = await onSave(text)
    setSaving(false)

    if (result) {
      setError(result)
    } else {
      onClose()
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>

      <div className="grid gap-2">
        <Label htmlFor="text-dialog-field">{label}</Label>
        <Textarea
          id="text-dialog-field"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={placeholder}
          className="min-h-32"
          autoFocus
        />
      </div>

      {error && (
        <p
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          role="alert"
        >
          {error}
        </p>
      )}

      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Cancelar
          </Button>
        </DialogClose>
        <Button type="submit" disabled={saving || text.trim() === initialText.trim()}>
          {saving ? 'Salvando…' : saveLabel}
        </Button>
      </DialogFooter>
    </form>
  )
}

export default TextDialog
