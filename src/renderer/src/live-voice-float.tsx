import { useTranslate } from '@/i18n/use-translate'
import './assets/main.css'

import { StrictMode, useEffect } from 'react'
import { LiveVoiceFloatRoot } from './components/live-voice-float/LiveVoiceFloatRoot'
import { RecoverableRenderErrorBoundary } from './components/error-boundaries/RecoverableRenderErrorBoundary'
import { applyStartupAppTheme, useAppThemePaint } from './app-shell/appearance/use-app-theme-paint'
import { buildAppFontFamily } from './app-shell/appearance/app-font-family'
import { I18nProvider } from './i18n/I18nProvider'
import { useAppStore } from './store/index'
import { useAppStoreKey } from './store/use-app-store-keys'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import { getOrCreateRendererRoot } from './app-shell/startup/react-renderer-root'

function applyFloatFonts(settings: GlobalSettings | null): void {
  document.documentElement.style.setProperty(
    '--app-font-family',
    buildAppFontFamily(settings?.appFontFamily)
  )
}

// Seed this separate store synchronously to prevent OS-theme flash before async appearance hydration.
let startupSettings: GlobalSettings | null = null
try {
  startupSettings = window.api.settings.getSync()
} catch {
  // Async hydration below remains available if the startup read fails.
}
if (startupSettings) {
  useAppStore.setState({ settings: startupSettings })
}
applyStartupAppTheme(startupSettings)
applyFloatFonts(startupSettings)

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Live voice float root element not found.')
}

function FloatSettingsSync(): null {
  const settings = useAppStoreKey('settings')
  useAppThemePaint()

  useEffect(() => {
    let disposed = false
    const setSettings = (next: GlobalSettings): void => {
      if (!disposed) {
        useAppStore.setState({ settings: next })
      }
    }
    const offChanged = window.api.settings.onChanged((updates) => {
      const current = useAppStore.getState().settings
      if (current) {
        setSettings({ ...current, ...updates })
      }
    })
    void window.api.settings
      .get()
      .then(setSettings)
      .catch(() => undefined)
    return () => {
      disposed = true
      offChanged()
    }
  }, [])

  useEffect(() => {
    applyFloatFonts(settings)
  }, [settings])

  return null
}

function FloatSurface(): React.JSX.Element {
  const t = useTranslate()
  return (
    <RecoverableRenderErrorBoundary
      boundaryId="live-voice-float.root"
      surface="overlay"
      title={t('components.live-voice-float.errorTitle', 'Live voice hit an error.')}
      description={t(
        'components.live-voice-float.errorDescription',
        'The floating window could not finish rendering. Retry to remount it.'
      )}
    >
      <LiveVoiceFloatRoot />
    </RecoverableRenderErrorBoundary>
  )
}

getOrCreateRendererRoot(rootElement, import.meta.hot?.data).render(
  <StrictMode>
    <I18nProvider>
      <FloatSettingsSync />
      <FloatSurface />
    </I18nProvider>
  </StrictMode>
)
