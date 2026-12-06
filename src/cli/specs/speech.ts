import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const SPEECH_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['speech', 'openai-key', 'status'],
    summary: 'Show whether this host has an OpenAI key for cloud voice dictation',
    usage: 'orca speech openai-key status [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['orca speech openai-key status --json']
  },
  {
    path: ['speech', 'openai-key', 'set'],
    summary: 'Save the OpenAI key cloud voice dictation uses on this host, read from stdin',
    usage: 'orca speech openai-key set [--json] < key-file',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      'Reads the key from stdin so it never lands in shell history or a process list.',
      'The host that runs dictation seals it, so a headless `orca serve` host can use it.'
    ],
    examples: [
      'printf %s "$OPENAI_API_KEY" | orca speech openai-key set',
      '$env:OPENAI_API_KEY | orca speech openai-key set'
    ]
  },
  {
    path: ['speech', 'fish-key', 'set'],
    summary: 'Save the Fish Audio key spoken replies use on this host, read from stdin',
    usage: 'orca speech fish-key set [--json] < key-file',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      'Reads the key from stdin so it never lands in shell history or a process list.',
      'The host that speaks the replies seals it, so a headless `orca serve` host can use it.'
    ],
    examples: [
      'printf %s "$FISH_API_KEY" | orca speech fish-key set',
      '$env:FISH_API_KEY | orca speech fish-key set'
    ]
  },
  {
    path: ['speech', 'fish-key', 'status'],
    summary: 'Show whether this host has a Fish Audio key for spoken replies',
    usage: 'orca speech fish-key status [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['orca speech fish-key status --json']
  },
  {
    path: ['speech', 'fish-key', 'clear'],
    summary: 'Remove the Fish Audio key spoken replies use on this host',
    usage: 'orca speech fish-key clear [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['orca speech fish-key clear']
  },
  {
    path: ['speech', 'openai-key', 'clear'],
    summary: 'Remove the OpenAI key cloud voice dictation uses on this host',
    usage: 'orca speech openai-key clear [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['orca speech openai-key clear']
  }
]
