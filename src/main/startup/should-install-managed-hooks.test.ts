import { describe, expect, it } from 'vitest'
import { shouldInstallManagedHooks } from './configure-process'
import type { OrcaPaths } from '../persistence/orca-home'
import { join } from 'node:path'

const appData = join('home', 'me', 'Library', 'Application Support')
const home = join('home', 'me')

function paths(userData: string): OrcaPaths {
  return { userData, appData, home }
}

describe('shouldInstallManagedHooks', () => {
  it('installs hooks for the packaged app and the shared real profiles', () => {
    expect(shouldInstallManagedHooks(false, paths(join(appData, 'orca')))).toBe(true)
    expect(shouldInstallManagedHooks(true, paths(join(appData, 'orca-dev')))).toBe(true)
  })

  it('leaves an isolated dev profile without managed hooks', () => {
    // The scripts land in a user-wide folder that real agents read; an isolated run must not rewrite them.
    expect(shouldInstallManagedHooks(true, paths(join(home, '.orca-voice-dev')))).toBe(false)
  })

  it('keeps installing for a dev build on a real profile', () => {
    expect(shouldInstallManagedHooks(true, paths(join(home, '.orca')))).toBe(true)
  })
})
