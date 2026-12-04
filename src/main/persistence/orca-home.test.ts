import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import { sharedOrcaHome, type OrcaPaths } from './orca-home'

const appData = join('home', 'me', 'Library', 'Application Support')
const home = join('home', 'me')

function paths(userData: string, xdgDataHome?: string): OrcaPaths {
  return { userData, appData, home, ...(xdgDataHome ? { xdgDataHome } : {}) }
}

describe('sharedOrcaHome', () => {
  it.each(['orca', 'orca-dev'])('keeps the %s profile on the real ~/.orca', (profile) => {
    expect(sharedOrcaHome(paths(join(appData, profile)))).toBe(join(home, '.orca'))
  })

  it('keeps a shared-home server machine root on the real ~/.orca', () => {
    expect(sharedOrcaHome(paths(join(home, '.orca-0a1b2c3d')))).toBe(join(home, '.orca'))
  })

  it('keeps an orcad XDG data folder on the real ~/.orca', () => {
    const xdg = join(home, '.local', 'share')
    expect(sharedOrcaHome(paths(join(xdg, 'Orca'), xdg))).toBe(join(home, '.orca'))
  })

  it.each([
    ['ORCA_DEV_USER_DATA_PATH', join(home, '.orca-voice-dev')],
    ['a per-worktree profile', join('tmp', 'worktree', 'profile')]
  ])('gives %s its own folder under the profile', (_label, userData) => {
    expect(sharedOrcaHome(paths(userData))).toBe(join(userData, '.orca'))
  })
})
