import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSession, clock, defaults, duration, Session, warnings } from '../docs/timer.js'
import { validSettings } from '../docs/storage.js'

test('default session includes preparation, 21 rests and 2 block breaks', () => {
  const { phases, cues, total } = buildSession(defaults)
  assert.equal(total, duration(defaults) * 1000)
  assert.equal(clock(total / 1000), '25:10')
  assert.equal(phases.filter(p => p.name === 'Rest').length, 21)
  assert.equal(phases.filter(p => p.name === 'Block break').length, 2)
  assert.equal(phases.at(-1).name, 'Work')
  assert.equal(cues.filter(c => c.sound === 'gong').length, 24)
  assert.equal(cues[0].at, 10000)
  assert.equal(cues.at(-1).at, total)
  const frame = new Session(defaults, 0).frame(726000, () => {})
  assert.deepEqual([frame.phase.block,frame.phase.rep,frame.left,frame.totalLeft],[2,4,24000,784000])
})

test('endings have exact offsets, never mask a short work start', () => {
  assert.deepEqual(warnings('five', 40).map(c => c.at), [35000,36000,37000,38000,39000,40000])
  assert.deepEqual(warnings('split', 40).map(c => c.at), [30000,35000,35185,40000])
  assert.deepEqual(warnings('split', 5), [{ at: 5000, sound: 'long' }])
  assert.deepEqual(warnings('five', 2).map(c => c.at), [1000,2000])
})

test('one rep, no rest, no ready and immediate transitions', () => {
  const options = { ...defaults, reps: 1, work: 1, ready: 0, gap: 0, blocks: 2 }
  const { phases, cues, total } = buildSession(options)
  assert.equal(total, 2000)
  assert.equal(phases.length, 2)
  assert.deepEqual(cues.map(c => c.sound), ['gong','long','gong','long'])
  assert.deepEqual(cues.map(c => c.at), [0,1000,1000,2000])
  assert.equal(buildSession({ ...options, blocks: 1 }).phases.length, 1)
  assert.equal(buildSession({ ...options, reps: 2, rest: 0 }).total, 4000)
  assert.equal(clock(3600), '1:00:00')
})

test('pause cancels future cues, resume reschedules them once', () => {
  const s = new Session(defaults, 0)
  const plays = []
  const emit = (...args) => plays.push(args)
  s.frame(9800, emit)
  assert.deepEqual(plays, [['gong',200]])
  s.pause(9900)
  plays.length = 0
  assert.equal(s.frame(60000, emit).left, 100)
  assert.equal(plays.length, 0)
  s.resume(70000)
  s.frame(70000, emit)
  s.frame(70100, emit)
  assert.deepEqual(plays, [['gong',100]])
  assert.equal(s.frame(70200, emit).left, 39900)
})

test('late frames jump ahead without replaying missed sounds', () => {
  const s = new Session(defaults, 100)
  const fail = () => assert.fail('obsolete cue')
  assert.equal(s.frame(51000, fail).phase.name, 'Rest')
  assert.equal(s.frame(490100, fail).phase.name, 'Block break')
  assert.equal(s.frame(1700000, fail).phase, undefined)
})

test('both patterns emit only their scheduled cues for the full workout', () => {
  for (const pattern of ['five', 'split']) {
    const s = new Session({ ...defaults, pattern }, 0)
    const emitted = []
    for (let time = 0; time <= s.total + 200; time += 60) {
      s.frame(time, (sound, delay) => emitted.push({ at: time + delay, sound }))
    }
    assert.deepEqual(emitted, s.cues)
  }
})

test('saved settings require whole numbers and positive work and counts', () => {
  assert(validSettings(defaults))
  for (const bad of [{ work: 0 }, { rest: -2 }, { blocks: 0 }, { reps: 1.1 }, { ready: null }]) {
    assert(!validSettings({ ...defaults, ...bad }))
  }
})
