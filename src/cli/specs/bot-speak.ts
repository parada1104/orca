import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import { TEXT_FILE } from './slack'

export const BOT_SPEAK_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['bot', 'speak'],
    summary: "Turn text into an OGG/Opus voice note in this bot's voice, and print the file's path",
    usage:
      'orca bot speak (--text <text> | --text-file <path|->) [--out <file.ogg>] [--bot <name>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'text', 'text-file', 'out', 'bot'],
    notes: [
      "Run from a bot's chat, or name the bot with --bot. It posts nothing: send the file with `orca bot reply --file <path>`; Telegram shows it as a voice note.",
      "Speaks with the bot's own voice, or the one in Settings → Voice when it has none. Orca keeps the provider's key. Takes up to 4000 characters; Markdown is not read aloud.",
      'Needs `ffmpeg` on PATH when the voice provider does not answer in OGG/Opus.',
      TEXT_FILE
    ]
  }
]
