const MAX_PATH_CHARS = 4096

function isAbsolutePath(path: string): boolean {
  return path.startsWith('/') || /^[A-Za-z]:[\\/]/.test(path) || path.startsWith('\\\\')
}

/** A file the engine may open: absolute, with the extension it expects, and of sane length. */
export function isWakeWordFilePath(path: string, extension: string): boolean {
  return (
    path.length <= MAX_PATH_CHARS && isAbsolutePath(path) && path.toLowerCase().endsWith(extension)
  )
}

/** A leading ~ means the user's home, as in a shell; the renderer cannot know where that is. */
export function expandHomePath(path: string, homeDir: string | null): string {
  if (!homeDir || !path.startsWith('~/')) {
    return path
  }
  return homeDir.replace(/[\\/]+$/, '') + path.slice(1)
}
