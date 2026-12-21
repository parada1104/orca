import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const park = vi.hoisted(() => ({ visible: true, listeners: new Set<() => void>() }))
vi.mock('@/lib/window-activity/window-park-visibility', () => ({
  getWindowParkVisible: () => park.visible,
  subscribeWindowParkVisibility: (changed: () => void) => {
    park.listeners.add(changed)
    return () => park.listeners.delete(changed)
  }
}))

const { documentLiveTextViewer, documentViewerVisibility, keepDocumentSessionShown } =
  await import('./document-viewer-visibility')

const setWindowShown = (visible: boolean): void => {
  park.visible = visible
  park.listeners.forEach((changed) => changed())
}

describe('a live voice chat stays shown in a hidden window', () => {
  beforeEach(() => vi.stubGlobal('document', { visibilityState: 'visible' }))
  afterEach(() => {
    setWindowShown(true)
    vi.unstubAllGlobals()
  })

  it('keeps only the kept chat streaming while Orca is minimized, until released', () => {
    const owner = documentViewerVisibility('s-owner')
    const other = documentViewerVisibility('s-other')
    const ownerText = documentLiveTextViewer(true, async () => {}, undefined, 's-owner')
    const shownChanges = vi.fn()
    const stop = ownerText.subscribeShown(shownChanges)

    setWindowShown(false)
    expect(owner.hidden()).toBe(true)
    expect(ownerText.shown()).toBe(false)

    const release = keepDocumentSessionShown('s-owner')
    expect(owner.hidden()).toBe(false)
    expect(ownerText.shown()).toBe(true)
    expect(other.hidden()).toBe(true)
    expect(shownChanges).toHaveBeenCalledTimes(2)

    release()
    expect(owner.hidden()).toBe(true)
    expect(ownerText.shown()).toBe(false)
    stop()
  })
})
