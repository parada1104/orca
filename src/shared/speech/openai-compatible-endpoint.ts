const TRANSCRIPTION_PATH = '/audio/transcriptions'
const SPEECH_PATH = '/audio/speech'
const SIBLING_PATHS = [TRANSCRIPTION_PATH, SPEECH_PATH]

/** The validated, slash-normalized path an OpenAI-compatible suffix hangs off. */
function endpointBase(baseUrl: string): { url: URL; path: string } {
  let url: URL
  try {
    url = new URL(baseUrl.trim())
  } catch {
    throw new Error('Enter a full base URL, such as https://api.groq.com/openai/v1')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('The base URL must start with https:// or http://')
  }
  // fetch refuses these, and its error would echo the password.
  if (url.username || url.password) {
    throw new Error('Put the key in the API Key field, not in the base URL')
  }
  // A linear scan: /\/+$/ backtracks quadratically on long slash runs, and this runs per keystroke.
  const pathname = url.pathname
  let end = pathname.length
  while (end > 0 && pathname[end - 1] === '/') {
    end--
  }
  return { url, path: pathname.slice(0, end) }
}

function withSuffix(baseUrl: string, suffix: string): string {
  const { url, path } = endpointBase(baseUrl)
  // The form also accepts the full endpoint, so a saved `/audio/transcriptions` must not stack.
  const base = SIBLING_PATHS.reduce(
    (current, sibling) => (current.endsWith(sibling) ? current.slice(0, -sibling.length) : current),
    path
  )
  url.pathname = base.endsWith(suffix) ? base : `${base}${suffix}`
  return url.toString()
}

/** Accepts a base like `https://api.groq.com/openai/v1` or the full transcriptions URL. */
export function openAiCompatibleTranscriptionUrl(baseUrl: string): string {
  return withSuffix(baseUrl, TRANSCRIPTION_PATH)
}

/** Same base URL rules, for the speech endpoint a spoken reply is requested from. */
export function openAiCompatibleSpeechUrl(baseUrl: string): string {
  return withSuffix(baseUrl, SPEECH_PATH)
}

/** The model list most OpenAI-compatible servers expose next to their audio endpoints. */
export function openAiCompatibleModelsUrl(baseUrl: string): string {
  return withSuffix(baseUrl, '/models')
}

/** The kokoro-fastapi style voice list, narrowed to one model when there is one. */
export function openAiCompatibleVoicesUrl(baseUrl: string, model: string): string {
  const url = new URL(withSuffix(baseUrl, '/audio/voices'))
  if (model.trim()) {
    url.searchParams.set('model', model.trim())
  }
  return url.toString()
}

/** Whether a saved key may be reused: both base URLs must reach the same valid endpoint. */
export function isSameOpenAiCompatibleEndpoint(savedBaseUrl: string, baseUrl: string): boolean {
  try {
    return (
      openAiCompatibleTranscriptionUrl(savedBaseUrl) === openAiCompatibleTranscriptionUrl(baseUrl)
    )
  } catch {
    return false
  }
}
