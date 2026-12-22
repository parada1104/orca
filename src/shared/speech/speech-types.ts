import type { DictationTerm } from './dictation/dictation-dictionary'
export type SpeechModelType =
  | 'transducer'
  | 'paraformer'
  | 'whisper'
  | 'senseVoice'
  | 'nemo-ctc'
  | 'openai'
export type SpeechModelProvider = 'local' | 'openai' | 'openai-compatible'

export type SpeechModelDownloadFile = {
  name: string
  url: string
  sizeBytes: number
  sha256: string
}

/** One measured error rate: word error rate, or character error rate for Chinese, Japanese and Korean. */
export type SpeechModelErrorRate = {
  language: string
  percent: number
  metric: 'wer' | 'cer'
  test: 'librispeech' | 'fleurs'
  clips: number
  /** YYYY-MM-DD of the benchmark run. */
  measuredOn: string
}

export type SpeechModelManifest = {
  id: string
  label: string
  type: SpeechModelType
  provider: SpeechModelProvider
  /** The text pipeline's hint: one language, a bilingual pair such as 'zh-en', or 'multilingual'. */
  language: string
  /** Every language the model transcribes (ISO-639-1, plus 'yue' for Cantonese). */
  languages: readonly string[]
  /** Measured error rates; a supported language missing here has not been measured. */
  errorRates?: readonly SpeechModelErrorRate[]
  /** Licence of the downloaded weights; absent for cloud models. */
  licence?: string
  sizeBytes?: number
  downloadFiles?: SpeechModelDownloadFile[]
  files?: string[]
  /** The sherpa-onnx files an earlier Orca downloaded for this model; they no longer run. */
  legacyDownloadFiles?: SpeechModelDownloadFile[]
  sampleRate: number
  streaming: boolean
  recommended?: boolean
  /** Languages one-click setup offers this model for, ahead of the recommended default. */
  suggestedFor?: readonly string[]
  /** Retired: never offered for selection, and a saved selection moves to this model on load. */
  replacedBy?: string
  /** Codes the engine accepts (others crash or fail to load it); absent when it ignores the setting. */
  dictationLanguages?: readonly string[]
}

export type OpenAiCompatibleSpeechProvider = {
  baseUrl: string
  model: string
  /** Empty for servers that take no key. */
  apiKey: string
  /** Voice for spoken replies; empty when the provider has no speech endpoint or picks its own. */
  voice?: string
  /** Spoken replies only: the active provider. Fish Audio speaks through its own API with its own sealed key. */
  vendor?: 'fish-audio'
}

export type SpokenRepliesVendor = 'openai-compatible' | 'fish-audio'

export type FishAudioSpeechSettings = {
  model: string
  /** Fish `reference_id`; empty uses Fish's default voice. */
  voice: string
}

/** The spoken-replies record: both providers' settings side by side, `vendor` marking the active one. */
export type SpokenRepliesProvider = OpenAiCompatibleSpeechProvider & {
  fish?: FishAudioSpeechSettings
}

export type OpenAiCompatibleSpeechProviderSummary = Omit<
  OpenAiCompatibleSpeechProvider,
  'apiKey'
> & {
  hasApiKey: boolean
}

/** The Fish key stays in its own sealed file; only whether one is saved reaches the renderer. */
export type SpokenRepliesProviderSummary = OpenAiCompatibleSpeechProviderSummary & {
  fish: FishAudioSpeechSettings & { hasApiKey: boolean }
}

/** What the provider dialogs send to list models or voices; a blank key reuses the saved one. */
export type OpenAiCompatibleCatalogRequest = {
  baseUrl: string
  apiKey: string
  variant: 'speech-to-text' | 'spoken-replies'
  model?: string
  vendor?: 'fish-audio'
}

/** One sample sentence in the chosen voice, through the dialog's endpoint and the key saved for it. */
export type OpenAiCompatibleVoicePreviewRequest = OpenAiCompatibleCatalogRequest & {
  voice: string
  text: string
}

export type SpeechModelStatus = 'not-downloaded' | 'downloading' | 'extracting' | 'ready' | 'error'

export type SpeechAudio = {
  /** Plain ArrayBuffer: a Blob built from it crosses contextBridge, a Uint8Array view does not. */
  data: ArrayBuffer
  mimeType: string
}

export type SpeechModelState = {
  id: string
  status: SpeechModelStatus
  progress?: number
  error?: string
  /** Only the legacy sherpa-onnx files are on disk: downloading replaces them with the current ones. */
  needsUpdate?: true
}

export type SpeechTranscriptEvent = {
  text: string
  sessionId: string
}

/** Speech the engine has heard but not committed yet; only pause-cut on-device models send it. */
export type SpeechPendingEvent = {
  pending: boolean
  sessionId: string
}

/** Desktop audio posted from the preload straight to the speech process; 'end' follows the last frame. */
export type SpeechAudioPortMessage =
  | { type: 'feed'; samples: Float32Array; sampleRate: number }
  | { type: 'end' }

export type SpeechLifecycleEvent = {
  sessionId: string
}

export type SpeechErrorEvent = {
  error: string
  sessionId: string
}

export type DictationState = 'idle' | 'starting' | 'listening' | 'stopping' | 'error'

// See dictation-shortcut-mode.ts for Auto.
export type DictationMode = 'toggle' | 'hold'

export type SpeechGpuMode = 'auto' | 'off'

export type VoiceSettings = {
  enabled: boolean
  sttModel: string
  modelsDir: string
  /** 'auto' or an ISO-639-1 code. Not `language`: its stored 'en' default never came from the user. */
  dictationLanguage: string
  dictationMode: DictationMode
  dictationHoldToRecord: boolean
  /** Drops "um", "uh" and their equivalents in the dictation language before text is inserted. */
  removeFillerWords: boolean
  terminalConfirmBeforeInsert: boolean
  openAiApiKeyConfigured: boolean
  /** null = system default input device */
  microphoneDeviceId: string | null
  /** Cached label for display when the preferred device is unplugged */
  microphoneDeviceLabel: string | null
  /** Minutes an idle on-device model stays loaded; 0 unloads after each dictation, null never unloads. */
  unloadModelAfterMinutes: number | null
  /** Seconds of silence that end a toggled dictation; null never does. Absent = 60. */
  stopAfterSilenceSeconds?: number | null
  /** 'off' keeps on-device recognition on the CPU, for machines whose GPU driver hard-crashes. Absent = 'auto'. */
  speechGpu?: SpeechGpuMode
  /** Personal dictionary, used in every repo; each repo adds its own Repo.dictationTerms. */
  dictationTerms?: DictationTerm[]
  /** Adds the current repo's name as a hint (DictationTerm.hint). Absent = on. */
  dictationRepoNameHint?: boolean
  /** Sends each dictation's text through the AI cleanup agent before it lands. Absent = off. */
  aiCleanup?: boolean
  /** The agent the user agreed to send dictated text to; cleanup stays off for any other. */
  aiCleanupConsentAgent?: string
  /** Replaces the built-in cleanup instructions. Absent = built-in. */
  aiCleanupInstructions?: string
  /** Said to take back what came just before it; only AI cleanup acts on it. Absent = "scratch that". */
  dictationCorrectionWord?: string
  /** Speaks each new final bot reply in the native chat. Absent = off. */
  readRepliesAloud?: boolean
  /** Also speaks the last reply already in the chat when it opens. Absent = off. */
  readLastReplyOnOpen?: boolean
  /** Hands-free voice chat from the composer: listen, send, speak the reply, listen again. Absent = off. */
  liveVoiceMode?: boolean
  /** Silence that ends a live turn, in ms; one of LIVE_VOICE_END_OF_TURN_CHOICES_MS. Absent = 1200. */
  liveVoiceEndOfTurnMs?: number
  /** Extra silence after the end of turn in which more speech joins the same message, in ms; one of LIVE_VOICE_GRACE_CHOICES_MS (0 = off). Absent = 1000. */
  liveVoiceGraceMs?: number
  /** Unbroken speech over a reply that cuts it, in ms; one of LIVE_VOICE_INTERRUPT_CHOICES_MS. Absent = 500. */
  liveVoiceInterruptMs?: number
  /** Says a short acknowledgement when a live turn runs long while the agent works silently. Absent = on. */
  liveVoiceAck?: boolean
  /** How long a live turn may stay silent before the acknowledgement, in ms. Absent = 3500. */
  liveVoiceAckDelayMs?: number
  /** 0 hears only loud speech, 1 hears a whisper; 0.5 is the reference -40 dB onset. Absent = 0.5. */
  liveVoiceSensitivity?: number
  /** Calibrated sensitivity per microphone device id; it wins over liveVoiceSensitivity on that device. */
  liveVoiceSensitivityByDevice?: Record<string, number>
  /** Shows the floating window while a live session runs. Absent = on. */
  liveVoiceFloat?: boolean
  /** Talking over the bot cuts its reply. Absent = on. */
  liveVoiceInterrupt?: boolean
  /** Voice for spoken replies; empty uses the provider's own. Absent = empty. */
  liveVoiceVoice?: string
  /** Playback rate for spoken replies, 0.5-2. Absent = 1. */
  liveVoiceSpeed?: number
  /** How an open mic treats the playback device. Absent = 'only_speakerphone'. */
  liveVoiceDevicePolicy?: 'only_speakerphone' | 'no_bluetooth' | 'everywhere' | 'nowhere'
  /** 'wake-word' waits for the wake word before each turn instead of listening after every reply. Absent = 'continuous'. */
  liveVoiceListenMode?: 'continuous' | 'wake-word'
  /** The wake-word engine. Absent, or a 'none' saved before openWakeWord existed = 'openwakeword'. */
  wakeWordProvider?: 'none' | 'openwakeword' | 'picovoice'
  /** An openWakeWord preset, or 'custom' for openWakeWordModelPath. Absent = 'hey_jarvis'. */
  openWakeWordModel?: string
  /** Path to the user's own openWakeWord model (.onnx), used when openWakeWordModel is 'custom'. */
  openWakeWordModelPath?: string
  /** An openWakeWord model (.onnx) per bot id; it wins over the shared model. */
  openWakeWordModelPathByBot?: Record<string, string>
  /** 0.1..0.95: the score that counts as the wake word; higher wakes less by mistake. Absent = 0.5. */
  openWakeWordThreshold?: number
  /** A Porcupine built-in keyword, or 'custom' for wakeWordKeywordPath. Absent = 'porcupine'. */
  wakeWordKeyword?: string
  /** Absolute path to a custom Porcupine keyword file (.ppn), used when wakeWordKeyword is 'custom'. */
  wakeWordKeywordPath?: string
  /** Absolute path to the Porcupine language model (.pv) a non-English keyword needs; empty = English. */
  wakeWordModelPath?: string
  /** A keyword file (.ppn) per bot id, such as "oye <bot>"; it wins over the shared keyword. */
  wakeWordKeywordPathByBot?: Record<string, string>
  /** 0..1: higher misses less but wakes more by mistake. Absent = 0.5. */
  wakeWordSensitivity?: number
}

/** Where a dictation goes: an engine in the desktop's own process takes repoTerms, a host resolves worktreeId itself. */
export type DictationContext = {
  worktreeId?: string
  repoTerms?: DictationTerm[]
  repoName?: string
}
