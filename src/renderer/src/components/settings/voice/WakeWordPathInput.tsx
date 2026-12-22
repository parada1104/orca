import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { readIpcErrorMessage } from '@/runtime/errors/ipc-error'
import { Button } from '../../ui/button'
import { Input } from '../../ui/input'

type WakeWordPathInputProps = {
  id?: string
  value: string
  placeholder: string
  ariaLabel: string
  disabled?: boolean
  /** Opens a file picker beside the field; null from it means canceled. */
  picker?: { label: string; ariaLabel: string; pick: () => Promise<string | null> }
  /** Saved on blur or Enter, so typing a path never writes settings per keystroke. */
  onCommit: (value: string) => void
}

export function WakeWordPathInput({
  id,
  value,
  placeholder,
  ariaLabel,
  disabled,
  picker,
  onCommit
}: WakeWordPathInputProps): React.JSX.Element {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const commit = (): void => {
    const next = draft.trim()
    if (next !== value) {
      onCommit(next)
    }
  }
  const input = (
    <Input
      id={id}
      variant="code"
      className="h-8 w-72 max-w-full min-w-0"
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      spellCheck={false}
      disabled={disabled}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          commit()
        }
      }}
    />
  )
  if (!picker) {
    return input
  }
  return (
    <div className="flex max-w-full items-center gap-2">
      {input}
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={disabled}
        aria-label={picker.ariaLabel}
        onClick={() => {
          picker
            .pick()
            .then((path) => {
              if (path) {
                onCommit(path)
              }
            })
            .catch((error: unknown) => {
              toast.error(readIpcErrorMessage(error) ?? String(error))
            })
        }}
      >
        {picker.label}
      </Button>
    </div>
  )
}
