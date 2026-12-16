import { create } from 'zustand'

export type Screen = 'title' | 'run' | 'exam' | 'armory' | 'progress' | 'hunt' | 'settings'

interface UiState {
  screen: Screen
  setScreen: (s: Screen) => void
  reducedMotion: boolean
  sound: boolean
  setReducedMotion: (v: boolean) => void
  setSound: (v: boolean) => void
}

export const useUi = create<UiState>((set) => ({
  screen: 'title',
  setScreen: (screen) => set({ screen }),
  reducedMotion:
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  sound: false, // off by default
  setReducedMotion: (reducedMotion) => set({ reducedMotion }),
  setSound: (sound) => set({ sound }),
}))
