import { ExternalLink } from 'lucide-react'
import { openAppHttpLinkFromAnchor } from '@/lib/browser/navigation/app-http-link-open'

export function WakeWordDocLink({
  href,
  children
}: {
  href: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={openAppHttpLinkFromAnchor}
      className="inline-flex items-center gap-0.5 underline underline-offset-2 hover:text-foreground"
    >
      {children}
      <ExternalLink className="size-3" />
    </a>
  )
}
