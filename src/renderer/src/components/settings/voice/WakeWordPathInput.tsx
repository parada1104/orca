import { useEffect, useState } from 'react'
import { Input } from '../../ui/input'

type WakeWordPathInputProps = {
  id?: string
  value: string
  placeholder: string
  ariaLabel: string
  disabled?: boolean
  /** Saved on blur or Enter, so typing a path never writes settings per keystroke. */
  onCommit: (value: string) => void
}

export function WakeWordPathInput({
  id,
  value,
  placeholder,
  ariaLabel,
  disabled,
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
  return (
    <Input
      id={id}
      variant="code"
      className="h-8 w-72"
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
}
