// Gong partials are [frequency in Hz, peak gain, decay in seconds].
// The slightly detuned pairs give the ringing notes a natural shimmer.
export const gongs = {
  classic: {
    name: 'Classic gong', strike: 1.035,
    partials: [
      [220, .21, 1.65], [331, .14, 1.25], [443, .17, 1.5], [449, .095, 1.2],
      [626, .12, 1.1], [895, .08, .74], [1203, .05, .43], [1750, .045, .18]
    ]
  },
  bronze: {
    name: 'Deep bronze', strike: 1.09,
    partials: [
      [145, .23, 1.65], [288, .19, 1.6], [292, .12, 1.45], [418, .17, 1.2],
      [570, .09, .83], [833, .07, .42], [1760, .04, .13]
    ]
  },
  bowl: {
    name: 'Singing bowl', strike: 1.002,
    partials: [[392, .28, 1.65], [395, .18, 1.6], [1064, .11, 1.3], [2012, .04, .48]]
  },
  bell: {
    name: 'Boxing bell', strike: 1.012,
    partials: [[620, .18, .77], [941, .23, .95], [950, .15, .81], [1530, .13, .59], [2410, .09, .32]]
  },
  chime: {
    name: 'Bright chime', strike: 1,
    partials: [[784, .24, 1.18], [988, .17, 1.05], [1175, .15, 1.28], [2350, .045, .37]]
  }
}

export const beeps = {
  classic: { name: 'Classic beep', short: 1040, long: 770, wave: 'sine' },
  soft: { name: 'Soft tone', short: 660, long: 494, wave: 'sine' },
  digital: { name: 'Digital', short: 1320, long: 988, wave: 'triangle' },
  chirp: { name: 'Chirp', short: 800, long: 1250, wave: 'sine', sweep: true },
  buzzer: { name: 'Buzzer', short: 440, long: 330, wave: 'square' }
}

// WebKit chooses how to mix other apps. Request transient audio only for the
// cue itself and only after the listener has checked it on this device.
export function setMode(type) {
  try {
    navigator.audioSession.type = type
    return navigator.audioSession.type === type
  } catch {
    return false
  }
}

export class Sounds {
  constructor(onError, preferences = {}) {
    this.preferences = preferences
    this.onError = onError
    this.nodes = new Set()
  }

  unlock(volume, lower) {
    this.cancel()
    this.lower = lower
    setMode('ambient')
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext()
        this.master = this.ctx.createGain()
        this.master.connect(this.ctx.destination)
      }
      this.volume(volume)
      this.ctx.resume().catch(() => this.onError('Sound interrupted. Tap Resume to try again.'))
    } catch {
      this.onError('Audio unavailable. The visual timer still works.')
    }
  }

  volume(level) {
    if (this.master) this.master.gain.value = level / 100
  }

  cancel() {
    for (const node of this.nodes) {
      node.disconnect()
      node.stop()
    }
    this.nodes.clear()
    if (this.lower) setMode('ambient')
  }

  play(sound, delay = 0) {
    if (!this.master) return
    if (this.lower && !setMode('transient')) {
      this.lower = false
      setMode('ambient')
      this.onError('Music lowering unavailable. Using normal mixing.')
    }
    const start = this.ctx.currentTime + delay / 1000
    if (sound === 'gong') {
      const gong = gongs[this.preferences.gong] ?? gongs.classic
      for (const [hz, gain, decay] of gong.partials) {
        this.tone(start, hz, gain, decay, { strike: gong.strike })
      }
    } else {
      const beep = beeps[this.preferences.beep] ?? beeps.classic
      const long = sound === 'long'
      const gain = beep.wave === 'square' ? .22 : .45
      const glide = beep.sweep ? (long ? .5 : 1.8) : 1
      this.tone(start, beep[sound], gain, long ? .68 : .105, { wave: beep.wave, glide })
    }
  }

  tone(start, hz, level, length, { strike, wave = 'sine', glide = 1 }) {
    const node = this.ctx.createOscillator()
    const envelope = this.ctx.createGain()
    node.type = wave
    node.frequency.setValueAtTime(hz * (strike ?? 1), start)
    if (strike) node.frequency.exponentialRampToValueAtTime(hz, start + .16)
    if (glide !== 1) node.frequency.exponentialRampToValueAtTime(hz * glide, start + length)
    const gain = envelope.gain
    gain.setValueAtTime(0, start)
    gain.linearRampToValueAtTime(level, start + (strike && hz < 400 ? .038 : .006))
    if (strike) gain.exponentialRampToValueAtTime(.0001, start + length)
    else {
      gain.setValueAtTime(level, start + length - .025)
      gain.linearRampToValueAtTime(0, start + length)
    }
    node.connect(envelope).connect(this.master)
    this.nodes.add(node)
    node.onended = () => {
      this.nodes.delete(node)
      node.disconnect()
      envelope.disconnect()
      if (this.lower && !this.nodes.size) setMode('ambient')
    }
    node.start(start)
    node.stop(start + length)
  }
}
