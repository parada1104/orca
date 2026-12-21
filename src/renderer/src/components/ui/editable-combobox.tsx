import { useRef, useState } from 'react'
import { Check, ChevronsUpDown } from 'lucide-react'
import { Command, CommandItem, CommandList } from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { cn } from '@/lib/class-names'

type EditableComboboxProps = {
  id?: string
  value: string
  onChange: (value: string) => void
  /** Suggestions; the typed text is always a valid value, listed or not. */
  options: readonly string[]
  placeholder?: string
  disabled?: boolean
  /** Accessible name of the button that shows every option. */
  showAllLabel: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}

/** A text field that also suggests options, filtered by what is typed, and never forces a pick. */
export function EditableCombobox({
  id,
  value,
  onChange,
  options,
  placeholder,
  disabled,
  showAllLabel,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy
}: EditableComboboxProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  // Opening shows every option; only typing narrows the list.
  const [filtering, setFiltering] = useState(false)
  const anchorRef = useRef<HTMLDivElement>(null)
  const query = value.trim().toLowerCase()
  const visible =
    filtering && query ? options.filter((option) => option.toLowerCase().includes(query)) : options
  const listOpen = open && !disabled && visible.length > 0

  const pick = (option: string): void => {
    onChange(option)
    setOpen(false)
    setFiltering(false)
  }

  return (
    // cmdk handles arrows and Enter from any descendant, so the field itself drives the list.
    <Command shouldFilter={false} loop surface="inline" className="h-auto overflow-visible">
      <Popover open={listOpen} onOpenChange={setOpen}>
        <PopoverAnchor asChild>
          <div ref={anchorRef} className="relative">
            <Input
              id={id}
              value={value}
              placeholder={placeholder}
              disabled={disabled}
              role="combobox"
              aria-expanded={listOpen}
              aria-autocomplete="list"
              aria-invalid={ariaInvalid}
              aria-describedby={ariaDescribedBy}
              autoComplete="off"
              spellCheck={false}
              adornment={options.length > 0 ? 'trailing' : 'none'}
              onFocus={() => setOpen(true)}
              onChange={(event) => {
                onChange(event.target.value)
                setFiltering(true)
                setOpen(true)
              }}
              onKeyDown={(event) => {
                // cmdk swallows Enter; with no list showing it must still submit the form.
                if (event.key === 'Enter' && !listOpen) {
                  event.stopPropagation()
                }
              }}
            />
            {options.length > 0 ? (
              <button
                type="button"
                tabIndex={-1}
                aria-label={showAllLabel}
                title={showAllLabel}
                disabled={disabled}
                className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-muted-foreground hover:text-foreground disabled:pointer-events-none"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setFiltering(false)
                  setOpen((current) => !current)
                }}
              >
                <ChevronsUpDown className="size-3.5 opacity-50" />
              </button>
            ) : null}
          </div>
        </PopoverAnchor>
        <PopoverContent
          align="start"
          tone="menu"
          className="w-[var(--radix-popover-trigger-width)]"
          onOpenAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            if (event.target instanceof Node && anchorRef.current?.contains(event.target)) {
              event.preventDefault()
            }
          }}
        >
          <CommandList className="max-h-56">
            {visible.map((option) => (
              <CommandItem
                key={option}
                value={option}
                onSelect={() => pick(option)}
                selection="menu"
                density="menu"
              >
                <Check className={cn('size-3', option === value ? 'opacity-70' : 'opacity-0')} />
                {option}
              </CommandItem>
            ))}
          </CommandList>
        </PopoverContent>
      </Popover>
    </Command>
  )
}
