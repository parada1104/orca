// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { escStopsLiveVoice } from './live-voice-esc-scope'

const owner = { tabId: 'tab:irma', sessionId: 's-irma' }

function el(tag: string, attrs: Record<string, string>, ...children: HTMLElement[]): HTMLElement {
  const node = document.createElement(tag)
  for (const [name, value] of Object.entries(attrs)) {
    node.setAttribute(name, value)
  }
  node.append(...children)
  return node
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('live voice Esc scope', () => {
  it('stops from the owner chat, its composer, or the live bar', () => {
    const transcript = el('button', {})
    const composer = el('textarea', {})
    const bar = el('button', {})
    document.body.append(
      el('div', { 'data-structured-agent-session-overlay-tab-id': 'tab:irma' }, transcript),
      el(
        'div',
        { 'data-native-chat-composer-scope': 'agent-session:s-irma' },
        composer,
        el('div', { 'data-native-chat-live-voice': '' }, bar)
      )
    )
    for (const target of [transcript, composer, bar]) {
      expect(escStopsLiveVoice(target, owner)).toBe(true)
    }
  })

  it('leaves Esc alone from another chat, another bot, or the rest of Orca', () => {
    const otherChat = el('button', {})
    const otherComposer = el('textarea', {})
    const search = el('input', {})
    document.body.append(
      el('div', { 'data-structured-agent-session-overlay-tab-id': 'tab:cody' }, otherChat),
      el('div', { 'data-native-chat-composer-scope': 'agent-session:s-cody' }, otherComposer),
      search
    )
    for (const target of [otherChat, otherComposer, search, document.body]) {
      expect(escStopsLiveVoice(target, owner)).toBe(false)
    }
    expect(escStopsLiveVoice(null, owner)).toBe(false)
  })
})
