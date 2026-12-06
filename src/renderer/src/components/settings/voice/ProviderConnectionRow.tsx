import { CheckCircle2, Cloud, Unlink } from 'lucide-react'
import { Button } from '../../ui/button'
import { Label } from '../../ui/label'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

type ProviderConnectionRowProps = {
  title: string
  description: string
  connected: boolean
  editLabel: string
  clearLabel: string
  /** Shown instead of Edit while not connected; without it the row has no button then. */
  addLabel?: string
  /** Extra buttons ahead of Edit while connected. */
  actions?: React.ReactNode
  disabled: boolean
  onConfigure: () => void
  onClear: () => void
  className?: string
}

/** A cloud provider's row under a model table: its state, Edit and disconnect. */
export function ProviderConnectionRow({
  title,
  description,
  connected,
  editLabel,
  clearLabel,
  addLabel,
  actions,
  disabled,
  onConfigure,
  onClear,
  className
}: ProviderConnectionRowProps): React.JSX.Element {
  const t = useTranslate()
  return (
    <div
      data-settings-row=""
      className={cn('flex items-center justify-between gap-4 py-2', className)}
    >
      <div className="min-w-0 space-y-0.5">
        <div className="flex items-center gap-2">
          <Cloud className="size-4 shrink-0 text-muted-foreground" />
          <Label>{title}</Label>
          {connected && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <CheckCircle2 className="size-3.5" />
              {t('auto.components.settings.OpenAiTranscriptionSettingsRow.3b0ab3fc0b', 'Connected')}
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      {connected ? (
        <div className="flex shrink-0 items-center gap-1.5">
          {actions}
          <Button variant="outline" size="sm" disabled={disabled} onClick={onConfigure}>
            {editLabel}
          </Button>
          <button
            onClick={onClear}
            aria-label={clearLabel}
            disabled={disabled}
            className="rounded-md p-1 text-muted-foreground/50 transition-colors hover:text-destructive disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Unlink className="size-3.5" />
          </button>
        </div>
      ) : addLabel ? (
        <Button variant="outline" size="sm" disabled={disabled} onClick={onConfigure}>
          {addLabel}
        </Button>
      ) : null}
    </div>
  )
}
