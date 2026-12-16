export const defaults = { reps: 8, work: 40, rest: 20, blocks: 3, gap: 60, ready: 10, pattern: 'five' }
export const fields = {
  reps: ['Repetitions', 1, 99],
  work: ['Work', 1, 3599],
  rest: ['Rest', 0, 3599],
  blocks: ['Blocks', 1, 99],
  gap: ['Block break', 0, 3599],
  ready: ['Get ready', 0, 3599]
}

export function duration({ reps, work, rest, blocks, gap, ready }) {
  return ready + blocks * (reps * work + (reps - 1) * rest) + (blocks - 1) * gap
}

export function clock(seconds) {
  const part = n => String(n).padStart(2, '0')
  const hours = Math.floor(seconds / 3600)
  return (hours ? hours + ':' : '') + part(Math.floor(seconds / 60) % 60) + ':' + part(seconds % 60)
}

// Cue offsets are in milliseconds. Skip countdown warnings that would mask the gong.
export function warnings(pattern, work) {
  const seconds = pattern === 'five' ? [5, 4, 3, 2, 1] : [10, 5]
  const cues = []
  for (const n of seconds) {
    if (n >= work) continue
    const at = (work - n) * 1000
    cues.push({ at, sound: 'short' })
    if (pattern === 'split' && n === 5) cues.push({ at: at + 185, sound: 'short' })
  }
  cues.push({ at: work * 1000, sound: 'long' })
  return cues
}

export function buildSession(settings) {
  const { reps, work, rest, blocks, gap, ready, pattern } = settings
  const phases = [], cues = []
  const endings = warnings(pattern, work)
  let time = 0
  function add(name, seconds, block, rep) {
    if (!seconds) return
    time += seconds * 1000
    phases.push({ name, seconds, block, rep, end: time })
  }
  add('Get ready', ready, 1, 1)
  for (let block = 1; block <= blocks; block++) {
    for (let rep = 1; rep <= reps; rep++) {
      cues.push({ at: time, sound: 'gong' })
      for (const cue of endings) cues.push({ at: time + cue.at, sound: cue.sound })
      add('Work', work, block, rep)
      if (rep < reps) add('Rest', rest, block, rep)
    }
    if (block < blocks) add('Block break', gap, block, reps)
  }
  return { phases, cues, total: time }
}

// A wall-clock anchor lets delayed callbacks jump directly to the right phase.
export class Session {
  constructor(settings, now) {
    Object.assign(this, buildSession(settings))
    this.anchor = now
    this.pausedAt = null
    this.index = 0
    this.cursor = 0
  }

  get paused() { return this.pausedAt !== null }

  elapsed(now) {
    return Math.max(0, Math.min(this.total, this.pausedAt ?? (now - this.anchor)))
  }

  pause(now) {
    this.pausedAt = this.elapsed(now)
    // Any sounds scheduled ahead will be cancelled and need to be queued again.
    while (this.cursor && this.cues[this.cursor - 1].at > this.pausedAt) this.cursor--
  }

  resume(now) {
    this.anchor = now - this.pausedAt
    this.pausedAt = null
  }

  frame(now, play) {
    const elapsed = this.elapsed(now)
    const actual = this.pausedAt ?? (now - this.anchor)
    while (this.phases[this.index]?.end <= elapsed) this.index++
    if (!this.paused) {
      while (this.cues[this.cursor]?.at <= elapsed + 250) {
        const { at, sound } = this.cues[this.cursor++]
        if (at >= actual - 200) play(sound, Math.max(0, at - elapsed))
      }
    }
    const phase = this.phases[this.index]
    return {
      phase, next: this.phases[this.index + 1],
      left: phase ? phase.end - elapsed : 0,
      totalLeft: this.total - elapsed
    }
  }
}
