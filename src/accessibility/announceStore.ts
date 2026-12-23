import { create } from 'zustand'
import { useAnnouncePrefsStore, type AnnounceCategory } from '../stores/announcePrefsStore'

type Priority = 'assertive' | 'polite'

interface AnnounceState {
  assertiveMessage: string
  politeMessage: string
  pushMessage: (message: string, priority: Priority, append?: boolean) => void
}

let assertiveTimer: ReturnType<typeof setTimeout> | null = null
let politeTimer: ReturnType<typeof setTimeout> | null = null
const pending: Partial<Record<Priority, string>> = {}

export const useAnnounceStore = create<AnnounceState>()((set) => ({
  assertiveMessage: '',
  politeMessage: '',
  pushMessage: (message, priority, append = false) => {
    // LOOK and its hints can arrive in the same frame. Preserve both in one
    // live-region update when they share a priority.
    if (pending[priority] !== undefined) {
      pending[priority] = append ? pending[priority] + ' ' + message : message
      return
    }
    pending[priority] = message
    requestAnimationFrame(() => {
      const text = pending[priority]!
      delete pending[priority]
      set(priority === 'assertive' ? { assertiveMessage: text } : { politeMessage: text })
    })
    if (priority === 'assertive') {
      if (assertiveTimer) { clearTimeout(assertiveTimer) }
      set({ assertiveMessage: '' })
      assertiveTimer = setTimeout(() => {
        set({ assertiveMessage: '' })
        assertiveTimer = null
      }, 8000)
    } else {
      if (politeTimer) { clearTimeout(politeTimer) }
      set({ politeMessage: '' })
      politeTimer = setTimeout(() => {
        set({ politeMessage: '' })
        politeTimer = null
      }, 8000)
    }
  },
}))

export function announce(message: string, category: AnnounceCategory, fallbackPriority: Priority = 'polite') {
  const pref = useAnnouncePrefsStore.getState().prefs[category]
  if (pref === 'off') { return }
  const priority = pref === 'assertive' ? 'assertive' : pref === 'polite' ? 'polite' : fallbackPriority
  useAnnounceStore.getState().pushMessage(message, priority, category === 'hints')
}
