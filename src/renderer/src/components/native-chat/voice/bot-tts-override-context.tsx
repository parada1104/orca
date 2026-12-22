import { createContext, useContext, useMemo } from 'react'
import type { BotTtsOverride } from '../../../../../shared/speech/bot-tts-override'

/** The voice of the bot whose chat this is; undefined speaks as Settings › Voice. */
export const NativeChatBotTtsOverrideContext = createContext<BotTtsOverride | undefined>(undefined)

export function useNativeChatBotTtsOverride(): BotTtsOverride | undefined {
  return useContext(NativeChatBotTtsOverrideContext)
}

/** Keyed on its fields: a re-read bot is a new object, and a new value would re-render every row. */
function useStableBotTtsOverride(override: BotTtsOverride | undefined): BotTtsOverride | undefined {
  const provider = override?.provider
  const model = override?.model
  const voice = override?.voice
  const chosenFor = override?.chosenFor
  const maxSpokenChars = override?.maxSpokenChars
  return useMemo(
    () =>
      provider || model || voice || maxSpokenChars !== undefined
        ? {
            ...(provider ? { provider } : {}),
            ...(model ? { model } : {}),
            ...(voice ? { voice } : {}),
            ...(chosenFor ? { chosenFor } : {}),
            ...(maxSpokenChars !== undefined ? { maxSpokenChars } : {})
          }
        : undefined,
    [provider, model, voice, chosenFor, maxSpokenChars]
  )
}

/** Gives the rows of a bot's chat that bot's voice; a chat without a bot speaks as Settings › Voice. */
export function NativeChatBotTtsOverrideProvider({
  bot,
  children
}: {
  bot: { ttsOverride?: BotTtsOverride } | null
  children: React.ReactNode
}): React.JSX.Element {
  const value = useStableBotTtsOverride(bot?.ttsOverride)
  return (
    <NativeChatBotTtsOverrideContext.Provider value={value}>
      {children}
    </NativeChatBotTtsOverrideContext.Provider>
  )
}
