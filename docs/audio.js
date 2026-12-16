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
  constructor(onError) {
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
      // Inharmonic partials with a brief bright strike and a slower, lower bloom.
      for (const [hz, gain, decay] of [
        [220, .21, 1.65], [331, .14, 1.25], [443, .17, 1.5], [449, .095, 1.2],
        [626, .12, 1.1], [895, .08, .74], [1203, .05, .43], [1750, .045, .18]
      ]) this.tone(start, hz, gain, decay, true)
    } else {
      this.tone(start, sound === 'long' ? 770 : 1040, .45, sound === 'long' ? .68 : .105, false)
    }
  }

  tone(start, hz, level, length, gong) {
    const node = this.ctx.createOscillator()
    const envelope = this.ctx.createGain()
    node.frequency.value = hz
    if (gong) {
      node.frequency.setValueAtTime(hz * 1.035, start)
      node.frequency.exponentialRampToValueAtTime(hz, start + .16)
    }
    const gain = envelope.gain
    gain.setValueAtTime(0, start)
    gain.linearRampToValueAtTime(level, start + (hz < 400 ? .038 : .006))
    if (gong) gain.exponentialRampToValueAtTime(.0001, start + length)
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
