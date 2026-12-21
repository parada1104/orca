import { useEffect, useState } from 'react'
import { globalTtsView, type GlobalTtsView } from '../../../../../shared/speech/bot-tts-override'

export type GlobalTtsViewState =
  | { status: 'loading' }
  /** The paired web client has no spoken replies. */
  | { status: 'unavailable' }
  | {
      status: 'ready'
      view: GlobalTtsView
      /** The OpenAI-compatible endpoint, and the saved record that holds its key. */
      openAi: { baseUrl: string; record: 'spoken-replies' | 'speech-to-text' } | null
    }

/** Settings › Voice as the bot's voice page sees it: never a key, only whether each provider has one. */
export function useGlobalTtsView(): GlobalTtsViewState {
  const [state, setState] = useState<GlobalTtsViewState>({ status: 'loading' })
  useEffect(() => {
    const speech = window.api.speech
    if (!speech.getOpenAiCompatibleTtsProvider || !speech.synthesizeSpeech) {
      setState({ status: 'unavailable' })
      return
    }
    let cancelled = false
    void (async () => {
      const summary = await speech.getOpenAiCompatibleTtsProvider().catch(() => null)
      // Spoken replies fall back to the speech-to-text endpoint when their own record has none.
      const openAi = summary?.baseUrl
        ? summary
        : await speech.getOpenAiCompatibleProvider().catch(() => null)
      if (!cancelled) {
        setState({
          status: 'ready',
          view: globalTtsView(summary, openAi, summary?.fish.hasApiKey === true),
          openAi: openAi?.baseUrl
            ? {
                baseUrl: openAi.baseUrl,
                record: openAi === summary ? 'spoken-replies' : 'speech-to-text'
              }
            : null
        })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])
  return state
}
