#!/usr/bin/env node
// Resolves rebase conflicts in locale catalogs (src/renderer/src/i18n/locales/*.json) key by key:
// starts from the upstream side and applies what the replayed fork commit added, changed or removed
// relative to its base. A key both sides changed to different values stops the merge.
// Usage, inside a stopped rebase: node config/scripts/git/merge-locale-conflicts.mjs <file.json>...
import { execFileSync } from 'node:child_process'
import { realpathSync, writeFileSync } from 'node:fs'

const MISSING = Symbol('missing')

// Only the base may be absent (a file both sides added); an unreadable side must stop the merge.
function stage(index, path) {
  let text
  try {
    text = execFileSync('git', ['show', `:${index}:${path}`], {
      encoding: 'utf8',
      // Locale catalogs outgrew execFileSync's 1 MiB default buffer.
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore']
    })
  } catch (error) {
    if (index === 1) {
      return {}
    }
    throw new Error(`${path} has no stage ${index} to merge; resolve it by hand`, { cause: error })
  }
  return JSON.parse(text)
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// upstream = HEAD during a rebase (stage 2); fork = the commit being replayed (stage 3).
export function mergeLocale(base, upstream, fork, path = '') {
  if (!isObject(upstream) || !isObject(fork)) {
    if (same(fork, base)) {
      return upstream
    }
    if (same(upstream, base) || same(upstream, fork)) {
      return fork
    }
    throw new Error(
      `Both sides changed ${path}: upstream=${JSON.stringify(upstream)} fork=${JSON.stringify(fork)}`
    )
  }
  const baseObject = isObject(base) ? base : {}
  const merged = {}
  const keys = [...Object.keys(upstream), ...Object.keys(fork).filter((key) => !(key in upstream))]
  for (const key of keys) {
    const b = key in baseObject ? baseObject[key] : MISSING
    const u = key in upstream ? upstream[key] : MISSING
    const f = key in fork ? fork[key] : MISSING
    const removedByFork = f === MISSING && b !== MISSING && same(u, b)
    const removedByUpstream = u === MISSING && b !== MISSING && same(f, b)
    if (removedByFork || removedByUpstream) {
      continue
    }
    if (u === MISSING) {
      merged[key] = f
    } else if (f === MISSING) {
      merged[key] = u
    } else {
      merged[key] = mergeLocale(b === MISSING ? undefined : b, u, f, `${path}.${key}`)
    }
  }
  return merged
}

// realpath: run from a symlinked temp dir (macOS /tmp, /var) the guard must still match.
if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  for (const path of process.argv.slice(2)) {
    const merged = mergeLocale(stage(1, path), stage(2, path), stage(3, path))
    writeFileSync(path, `${JSON.stringify(merged, null, 2)}\n`)
    console.log(`merged ${path}`)
  }
}
