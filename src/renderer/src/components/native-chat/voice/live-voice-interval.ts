/** Session timers must keep ticking with Orca hidden, so unlike installWindowVisibilityInterval this never pauses. */
export function installLiveVoiceInterval(args: {
  run: () => void
  intervalMs: number
}): () => void {
  const id = setInterval(args.run, args.intervalMs)
  return () => clearInterval(id)
}
