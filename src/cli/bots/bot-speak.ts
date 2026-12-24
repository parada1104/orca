// `orca bot speak`: text to an OGG/Opus file in the bot's voice; the host synthesizes, so no key reaches this process.
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { runProcess } from '@orca/process-host'
import { isOggOpus } from '../../shared/speech/ogg-opus'
import { resolveCallerFilePath } from '../arguments/caller-file-path'
import { getPresentStringFlag } from '../arguments/flags'
import { callerChat } from '../automations/automation-caller-chat'
import type { CommandHandler } from '../dispatch/dispatch'
import { toWslCallerPath } from '../hosts/wsl-caller-distro'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import { readMessageText } from '../slack/slack-action-args'
import { refuseForwardedShell } from '../slack/slack-action-files'
import { findBot } from './bot'

// Past the host's own waits: a rate-limited provider is retried up to four times, 30 s each.
const SPEAK_TIMEOUT_MS = 180_000
const ENCODE_TIMEOUT_MS = 60_000
// 48 kHz mono Opus, as Telegram's own voice notes.
const FFMPEG_ARGS =
  '-v error -i pipe:0 -vn -ac 1 -ar 48000 -c:a libopus -b:a 32k -application voip -f ogg pipe:1'

const failed = (message: string) => new RuntimeClientError('audio_encode_failed', message)

async function encodeOggOpus(audio: Buffer): Promise<Buffer> {
  const encoded = await runProcess({
    program: 'ffmpeg',
    args: FFMPEG_ARGS.split(' '),
    input: audio,
    timeoutMs: ENCODE_TIMEOUT_MS,
    captureStdoutAsBytes: true
  }).catch((error: NodeJS.ErrnoException) => {
    throw failed(
      error.code === 'ENOENT'
        ? 'The voice came back in another format and ffmpeg, which converts it, is not installed or not on PATH.'
        : `Could not run ffmpeg: ${error.message}`
    )
  })
  const ogg = encoded.stdoutBytes
  if (encoded.code !== 0 || encoded.outputTruncated || !ogg || !isOggOpus(ogg)) {
    const reason = encoded.timedOut ? 'it took too long' : encoded.stderr.trim().slice(-300)
    throw failed(`ffmpeg could not convert the audio: ${reason}`)
  }
  return ogg
}

export const BOT_SPEAK_HANDLERS: Record<string, CommandHandler> = {
  'bot speak': async ({ flags, client, json, cwd }) => {
    refuseForwardedShell()
    const out = getPresentStringFlag(flags, 'out')
    const text = await readMessageText(flags, cwd, true)
    const selector = getPresentStringFlag(flags, 'bot')
    const botId = selector ? (await findBot(client, selector)).id : undefined
    const spoken = await client.call<{ bot: string; mimeType: string; audioBase64: string }>(
      'speech.synthesize',
      { ...callerChat(), ...(botId ? { botId } : {}), text },
      { timeoutMs: SPEAK_TIMEOUT_MS }
    )
    const audio = Buffer.from(spoken.result.audioBase64, 'base64')
    const ogg = isOggOpus(audio) ? audio : await encodeOggOpus(audio)
    const path = out
      ? resolveCallerFilePath(out, cwd)
      : join(await mkdtemp(join(tmpdir(), 'orca-voice-')), 'voice.ogg')
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, ogg)
    const result = { path: toWslCallerPath(path), bot: spoken.result.bot, bytes: ogg.length }
    printResult({ ...spoken, result }, json, (value) => value.path)
  }
}
