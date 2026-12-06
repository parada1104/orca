import { useCallback, useEffect, useState } from 'react'
import { readIpcErrorMessage } from '@/runtime/errors/ipc-error'

export type CatalogQuery = { baseUrl: string; apiKey: string; model: string }

/** The models and voices an OpenAI-compatible server offers; the main process reads them so the key stays there. */
export function useOpenAiCompatibleCatalog(variant: 'speech-to-text' | 'spoken-replies') {
  const spokenReplies = variant === 'spoken-replies'
  const [models, setModels] = useState<string[]>([])
  const [voices, setVoices] = useState<string[]>([])
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  // Each query (re)loads its list.
  const [modelsQuery, setModelsQuery] = useState<CatalogQuery | null>(null)
  const [voicesQuery, setVoicesQuery] = useState<CatalogQuery | null>(null)

  const resetCatalog = useCallback(() => {
    setModels([])
    setVoices([])
    setCatalogError(null)
    setModelsQuery(null)
    setVoicesQuery(null)
  }, [])

  useEffect(() => {
    if (modelsQuery === null) {
      return
    }
    let cancelled = false
    setCatalogLoading(true)
    setCatalogError(null)
    void Promise.resolve(
      window.api.speech.listOpenAiCompatibleModels?.({
        baseUrl: modelsQuery.baseUrl,
        apiKey: modelsQuery.apiKey,
        variant
      })
    )
      .then((list) => {
        if (!cancelled) {
          setModels(list ?? [])
          setVoicesQuery(modelsQuery)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setModels([])
          setVoices([])
          setCatalogError(readIpcErrorMessage(err) ?? '')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setCatalogLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [modelsQuery, variant])

  useEffect(() => {
    if (voicesQuery === null || !spokenReplies) {
      return
    }
    let cancelled = false
    void Promise.resolve(
      window.api.speech.listOpenAiCompatibleVoices?.({ ...voicesQuery, variant })
    )
      .catch(() => null)
      .then((list) => {
        if (!cancelled) {
          // No voice list (404) keeps the voice a typed field.
          setVoices(list ?? [])
        }
      })
    return () => {
      cancelled = true
    }
  }, [voicesQuery, spokenReplies, variant])

  return {
    models,
    voices,
    catalogLoading,
    catalogError,
    setModelsQuery,
    setVoicesQuery,
    resetCatalog
  }
}
