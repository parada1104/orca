import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { normalizeRuntimePathForComparison } from '../../shared/file-access/cross-platform-path'
import { getCanonicalUserDataPath } from './loading-store/user-data-path'

export type OrcaPaths = {
  userData: string
  appData: string
  home: string
  xdgDataHome?: string
}

/** A shared-home SSH server's per-machine data root, `~/.orca-<machine key prefix>`. */
const MACHINE_DATA_ROOT = /^\.orca-[a-f0-9]{8}$/u

/**
 * Where this instance keeps user-wide Orca state: the real `~/.orca` for every profile a real setup
 * runs on (desktop, shared dev, orcad's defaults, shared-home servers), and `<userData>/.orca` for any
 * other data folder, so isolated runs never write into the real setup.
 */
export function sharedOrcaHome(paths: OrcaPaths = currentOrcaPaths()): string {
  return isRealSetupProfile(paths) ? join(paths.home, '.orca') : join(paths.userData, '.orca')
}

export function isRealSetupProfile(paths: OrcaPaths): boolean {
  // Case-folded: app.setName can recase a default profile's path on case-insensitive disks.
  const comparable = (path: string) => normalizeRuntimePathForComparison(path).toLowerCase()
  const userData = comparable(paths.userData)
  const standardProfiles = [
    join(paths.appData, 'orca'),
    join(paths.appData, 'orca-dev'),
    join(paths.home, '.orca'),
    ...(paths.xdgDataHome ? [join(paths.xdgDataHome, 'Orca')] : [])
  ].map(comparable)
  const machineDataRoot =
    comparable(dirname(paths.userData)) === comparable(paths.home) &&
    MACHINE_DATA_ROOT.test(basename(userData))
  return standardProfiles.includes(userData) || machineDataRoot
}

/** Falls back to the real setup before startup resolves the app paths, where no profile is known yet. */
export function currentOrcaPaths(): OrcaPaths {
  const home = homedir()
  try {
    return {
      userData: getCanonicalUserDataPath(),
      appData: getAppEnvironment().getPath('appData'),
      home,
      xdgDataHome: process.env.XDG_DATA_HOME || undefined
    }
  } catch {
    return { userData: join(home, '.orca'), appData: '', home }
  }
}
