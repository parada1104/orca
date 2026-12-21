import type { SecretAtRestProtection } from '../../../shared/secure-storage/secret-at-rest-protection'
import type { DictationCleanupResult } from '../../../shared/speech/dictation/dictation-cleanup'
import type { BotTtsOverride } from '../../../shared/speech/bot-tts-override'
import type {
  DictationContext,
  OpenAiCompatibleCatalogRequest,
  OpenAiCompatibleVoicePreviewRequest,
  OpenAiCompatibleSpeechProvider,
  OpenAiCompatibleSpeechProviderSummary,
  SpeechAudio,
  SpeechErrorEvent,
  SpeechLifecycleEvent,
  SpeechModelManifest,
  SpeechModelState,
  SpeechPendingEvent,
  SpeechTranscriptEvent,
  SpokenRepliesProviderSummary,
  SpokenRepliesVendor
} from '../../../shared/speech/speech-types'

export type SpeechApi = {
  getCatalog: () => Promise<SpeechModelManifest[]>
  getModelStates: () => Promise<SpeechModelState[]>
  getOpenAiApiKeyStatus: () => Promise<{
    configured: boolean
    protection: SecretAtRestProtection | null
  }>
  saveOpenAiApiKey: (apiKey: string) => Promise<{ configured: boolean }>
  clearOpenAiApiKey: () => Promise<{ configured: boolean }>
  /** Never returns the saved key. */
  getOpenAiCompatibleProvider: () => Promise<OpenAiCompatibleSpeechProviderSummary | null>
  /** A blank key keeps the saved one while the base URL is unchanged. */
  saveOpenAiCompatibleProvider: (provider: OpenAiCompatibleSpeechProvider) => Promise<void>
  clearOpenAiCompatibleProvider: () => Promise<void>
  /** Both providers' settings; never a key, only whether each has one. */
  getOpenAiCompatibleTtsProvider: () => Promise<SpokenRepliesProviderSummary | null>
  /** Saves the provider named by `vendor` (OpenAI-compatible when absent) and makes it active. */
  saveOpenAiCompatibleTtsProvider: (provider: OpenAiCompatibleSpeechProvider) => Promise<void>
  /** Switches to a provider that is already set up. */
  selectSpokenRepliesProvider: (vendor: SpokenRepliesVendor) => Promise<void>
  /** Forgets the OpenAI-compatible endpoint and key; the Fish settings stay. */
  clearOpenAiCompatibleTtsProvider: () => Promise<void>
  clearFishAudioApiKey: () => Promise<void>
  /** The provider's speech models, read by the main process; absent in the paired web client. */
  listOpenAiCompatibleModels?: (request: OpenAiCompatibleCatalogRequest) => Promise<string[]>
  /** Null when the provider has no voice list. */
  listOpenAiCompatibleVoices?: (request: OpenAiCompatibleCatalogRequest) => Promise<string[] | null>
  /** Speaks a sample in one voice so ids without descriptions can be told apart. */
  previewOpenAiCompatibleVoice?: (
    request: OpenAiCompatibleVoicePreviewRequest
  ) => Promise<SpeechAudio>
  /** Speaks a reply's text through the saved provider, or a bot's own voice over it; absent in the paired web client. */
  synthesizeSpeech?: (text: string, botTtsOverride?: BotTtsOverride) => Promise<SpeechAudio>
  downloadModel: (modelId: string) => Promise<void>
  cancelDownload: (modelId: string) => Promise<void>
  deleteModel: (modelId: string) => Promise<void>
  startDictation: (
    modelId: string,
    context: DictationContext | undefined,
    sessionId: string
  ) => Promise<void>
  /** Resolves true when this chunk filled a cloud session's upload cap. */
  feedAudio: (samples: Float32Array, sampleRate: number, sessionId?: string) => Promise<boolean>
  stopDictation: (sessionId?: string) => Promise<void>
  /** Drops the session's audio and any text it hasn't returned yet, without transcribing the rest. */
  cancelDictation: (sessionId: string) => Promise<void>
  /** Absent in the paired web client: its host cleans up inside `speech.dictation.finish`. */
  cleanUpDictation?: (
    text: string,
    context: DictationContext | undefined,
    requestId: string
  ) => Promise<DictationCleanupResult>
  cancelDictationCleanup?: (requestId: string) => Promise<void>
  onPartialTranscript: (callback: (data: SpeechTranscriptEvent) => void) => () => void
  onFinalTranscript: (callback: (data: SpeechTranscriptEvent) => void) => () => void
  onSpeechPending: (callback: (data: SpeechPendingEvent) => void) => () => void
  onDownloadProgress: (
    callback: (data: { modelId: string; progress: number }) => void
  ) => () => void
  onReady: (callback: (data: SpeechLifecycleEvent) => void) => () => void
  onStopped: (callback: (data: SpeechLifecycleEvent) => void) => () => void
  onError: (callback: (data: SpeechErrorEvent) => void) => () => void
}
