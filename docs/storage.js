import { gongs, beeps } from './audio.js'
import { defaults, fields } from './timer.js'

const key = 'gym-timer.v1'
export function validSettings(s) {
  return s && ['five', 'split'].includes(s.pattern) &&
    Object.entries(fields).every(([id, [, min, max]]) =>
      Number.isInteger(s[id]) && s[id] >= min && s[id] <= max)
}

export function load(onError) {
  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const state = JSON.parse(raw)
      if (!state.workouts.every(w => typeof w.name === 'string' && validSettings(w.settings)) ||
          !validSettings(state.draft) || !Number.isInteger(state.selected) ||
          state.selected < -1 || state.selected >= state.workouts.length ||
          !Number.isInteger(state.volume) || state.volume < 0 || state.volume > 100) {
        throw new Error('Invalid settings')
      }
      // Workouts saved before sound selection have neither preference.
      if (!Object.hasOwn(gongs, state.gong)) state.gong = 'classic'
      if (!Object.hasOwn(beeps, state.beep)) state.beep = 'classic'
      return state
    }
  } catch {
    onError('Could not load saved workouts.')
  }
  return {
    workouts: [{ name: 'Full body', settings: { ...defaults } }],
    selected: 0, draft: { ...defaults }, volume: 80, lower: false, gong: 'classic', beep: 'classic'
  }
}

export function store(state, onError) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return true
  } catch {
    onError('Storage unavailable. Changes last only until you close the app.')
    return false
  }
}
