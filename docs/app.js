import { Session, clock, duration, fields, defaults, warnings } from './timer.js'
import { updates } from './updates.js'
import { Sounds, gongs, beeps } from './audio.js'
import { load, store } from './storage.js'

const $ = id => document.getElementById(id)
const main = document.querySelector('main')
const sheet = $('sheet')
const panel = $('panel')
const state = load(notice)
const audio = new Sounds(notice, state)
let session, tick, wakeLock, previewTimer
let completed = false
let wakePending = false

function notice(text) {
  const box = $('soundStatus') || $('notice')
  box.textContent = text
  box.hidden = !text
}

let unsaved = false
function persist() {
  unsaved = !store(state, notice)
  return !unsaved
}
function selected() { return state.workouts[state.selected] }
function dirty() {
  const original = selected()?.settings || defaults
  return Object.keys(defaults).some(key => state.draft[key] !== original[key])
}

function showDuration(id, seconds) {
  const el = $(id)
  const value = clock(seconds)
  if (value !== el.textContent) {
    el.textContent = value
    el.classList.toggle('wide-time', value.length > 5)
  }
}

function updateSetup() {
  $('name').textContent = selected()?.name || 'New workout'
  $('save').hidden = !selected() || !dirty()
  showDuration('duration', duration(state.draft))
  $('patternName').textContent = state.draft.pattern === 'five' ? 'Last 5 sec' : '10 and 5 sec'
  for (const [id, [, min, max]] of Object.entries(fields)) {
    const input = $(id)
    const value = state.draft[id]
    if (document.activeElement !== input) input.value = value + input.dataset.unit
    input.previousElementSibling.disabled = value <= min
    input.nextElementSibling.disabled = value >= max
  }
}

function change(key, value) {
  state.draft[key] = value
  persist()
  updateSetup()
}

function makeField(id, [title, min, max]) {
  const row = document.createElement('div')
  row.className = 'row field'
  row.innerHTML = '<label></label><div class="step"><button>−</button>' +
    '<input type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off"><button>+</button></div>'
  const label = row.querySelector('label')
  const input = row.querySelector('input')
  label.textContent = title
  label.htmlFor = input.id = id
  input.dataset.unit = ['reps', 'blocks'].includes(id) ? '' : ' s'
  input.maxLength = String(max).length
  input.onfocus = () => {
    input.value = state.draft[id]
    input.select()
  }
  input.onclick = () => input.select()
  input.oninput = () => {
    input.value = input.value.replace(/\D/g, '')
    if (input.value) change(id, Math.min(max, Math.max(min, Number(input.value))))
  }
  input.onblur = () => { input.value = state.draft[id] + input.dataset.unit }
  input.onkeydown = event => { if (event.key === 'Enter') input.blur() }
  row.querySelectorAll('button').forEach((button, index) => {
    button.setAttribute('aria-label', (index ? 'Increase ' : 'Decrease ') + title)
    button.onclick = () => change(id, state.draft[id] + (index ? 1 : -1))
  })
  $(['reps', 'work', 'rest'].includes(id) ? 'block' : 'session').append(row)
}

function openSheet(title) {
  panel.replaceChildren()
  $('sheetTitle').textContent = title
  $('close').textContent = 'Done'
  if (!sheet.open) sheet.showModal()
}

function action(text, handler, parent = panel, style = 'wide') {
  const button = document.createElement('button')
  button.textContent = text
  button.className = style
  button.onclick = handler
  parent.append(button)
  return button
}

function selectWorkout(index) {
  state.selected = index
  state.draft = { ...(selected()?.settings || defaults) }
  persist()
  updateSetup()
  sheet.close()
}

function switchTo(index) {
  if (index === state.selected && index !== -1) return sheet.close()
  if (!dirty() || confirm('Discard changes to this workout?')) selectWorkout(index)
}

function nameWorkout(mode, index = state.selected) {
  const item = state.workouts[index]
  openSheet(mode)
  $('close').textContent = 'Cancel'
  const form = document.createElement('form')
  form.innerHTML = '<input aria-label="Workout name" type="text" required maxlength="40" placeholder="Workout name"><p role="alert"></p><button class="wide primary">Save</button>'
  panel.append(form)
  const input = form.querySelector('input')
  if (mode === 'Rename') input.value = item.name
  if (mode === 'Duplicate') input.value = item.name.slice(0, 35) + ' copy'
  input.focus()
  input.select()
  form.onsubmit = event => {
    event.preventDefault()
    const name = input.value.trim()
    const invalid = state.workouts.some((w, i) =>
      !(mode === 'Rename' && index === i) && w.name.toLowerCase() === name.toLowerCase())
    if (!name || invalid) {
      form.querySelector('p').textContent = invalid ? 'That name is already in use.' : 'Enter a name.'
      return
    }
    if (mode === 'Rename') {
      item.name = name
      persist()
      updateSetup()
      library()
    } else {
      const copy = mode === 'Duplicate'
      if (copy && dirty() && !confirm('Discard changes and open the duplicate?')) return
      state.workouts.push({ name, settings: { ...(copy ? item.settings : state.draft) } })
      selectWorkout(state.workouts.length - 1)
    }
  }
}

function manage(index) {
  const item = state.workouts[index]
  openSheet(item.name)
  action('Rename', () => nameWorkout('Rename', index))
  action('Duplicate', () => nameWorkout('Duplicate', index))
  action('Delete', () => {
    if (!confirm('Delete “' + item.name + '” and its changes?')) return
    state.workouts.splice(index, 1)
    if (index === state.selected) return selectWorkout(state.workouts.length ? 0 : -1)
    if (index < state.selected) state.selected--
    persist()
    library()
  }, panel, 'wide danger')
  action('Back to workouts', library)
}

function library() {
  openSheet('My workouts')
  state.workouts.forEach(({ name, settings: s }, index) => {
    const row = document.createElement('div')
    row.className = 'row entry'
    const current = state.selected === index
    const button = action((current ? '✓ ' : '') + name, () => switchTo(index), row, current ? 'choice selected' : 'choice')
    const summary = document.createElement('small')
    summary.textContent = clock(duration(s)) + '  ·  ' + s.blocks + ' × ' + s.reps + '  ·  ' + s.work + 's / ' + s.rest + 's'
    button.append(summary)
    action('•••', () => manage(index), row, '').setAttribute('aria-label', 'Manage ' + name)
    panel.append(row)
  })
  action('＋ New workout', () => switchTo(-1), panel, 'wide primary')
}

$('library').onclick = library
$('saveAs').onclick = () => nameWorkout('Save as')
$('save').onclick = () => {
  selected().settings = { ...state.draft }
  persist()
  updateSetup()
}
$('close').onclick = () => sheet.close()
sheet.onclick = event => {
  if (event.target === sheet && event.clientY < sheet.getBoundingClientRect().top) sheet.close()
}

function endPreview() {
  clearInterval(previewTimer)
  previewTimer = undefined
  audio.cancel()
  const current = panel.querySelector('.playing')
  if (current) {
    current.classList.remove('playing')
    current.textContent = current.dataset.original
  }
}

function preview(button, replay = false) {
  const stop = !replay && button.classList.contains('playing')
  endPreview()
  if (stop) return
  const test = button.dataset.test
  const lower = test === 'lower' || (test !== 'normal' && state.lower)
  audio.unlock(state.volume, lower)
  button.dataset.original = button.textContent
  button.textContent = '■'
  button.classList.add('playing')
  let cues = [{ at: 0, sound: 'gong' }]
  if (test === 'beep') cues = [{ at: 0, sound: 'short' }, { at: 450, sound: 'long' }]
  if (test === 'five' || test === 'split') cues = warnings(test, test === 'five' ? 6 : 11)
  if (test === 'all') cues.push({ at: 1650, sound: 'short' }, { at: 2200, sound: 'long' })
  const start = performance.now() - cues[0].at
  const end = cues.at(-1).at + (cues.length === 1 ? 1800 : 800)
  let i = 0
  function step() {
    const at = performance.now() - start
    while (cues[i]?.at <= at + 100) {
      const cue = cues[i++]
      audio.play(cue.sound, Math.max(0, cue.at - at))
    }
    if (at >= end) {
      endPreview()
      if (test === 'normal') panel.querySelector('[data-test=lower]').disabled = false
      if (test === 'lower' && audio.lower && state.volume && audio.ctx?.state === 'running') $('verified').disabled = false
    }
  }
  previewTimer = setInterval(step, 60)
  step()
}

function soundOptions() {
  openSheet('Sounds')
  panel.append($('audioPanel').content.cloneNode(true))
  for (const [key, choices] of [['gong', gongs], ['beep', beeps]]) {
    const select = $(key)
    for (const [id, choice] of Object.entries(choices)) select.add(new Option(choice.name, id))
    select.value = state[key]
    select.onchange = () => {
      state[key] = select.value
      persist()
      preview(panel.querySelector('[data-test=' + key + ']'), true)
    }
  }
  for (const radio of panel.querySelectorAll('[name=pattern]')) {
    radio.checked = state.draft.pattern === radio.value
    radio.onchange = () => { endPreview(); change('pattern', radio.value) }
  }
  $('volume').value = state.volume
  $('percent').textContent = state.volume + '%'
  $('volume').oninput = event => {
    state.volume = Number(event.target.value)
    audio.volume(state.volume)
    $('percent').textContent = state.volume + '%'
    persist()
  }
  $('lowerTest').hidden = !navigator.audioSession
  $('lowerChoice').hidden = !state.verified || !navigator.audioSession
  panel.querySelector('[data-test=lower]').disabled = true
  for (const radio of panel.querySelectorAll('[name=mix]')) {
    radio.checked = state.lower === (radio.value === 'lower')
    radio.onchange = () => {
      endPreview()
      state.lower = radio.value === 'lower'
      persist()
    }
  }
  $('verified').onclick = () => {
    state.verified = state.lower = true
    persist()
    $('lowerChoice').hidden = false
    panel.querySelector('[value=lower]').checked = true
    $('lowerTest').open = false
  }
  for (const button of panel.querySelectorAll('[data-test]')) button.onclick = () => preview(button)
}

$('pattern').onclick = soundOptions
$('settings').onclick = () => {
  openSheet('Settings')
  panel.append($('settingsPanel').content.cloneNode(true))
  $('level').textContent = state.volume + '%  ›'
  $('openSounds').onclick = soundOptions
  updater.render()
}
sheet.onclose = () => {
  if (sheet.open) return
  if (previewTimer) endPreview()
  panel.replaceChildren()
}

function running() { return session && !session.paused && !completed }

async function keepAwake() {
  if (!running() || document.hidden || wakeLock || wakePending) return
  if (!navigator.wakeLock) return notice('Screen wake lock unavailable.')
  wakePending = true
  try {
    const lock = await navigator.wakeLock.request('screen')
    if (!running()) return void lock.release()
    wakeLock = lock
    lock.onrelease = () => { if (wakeLock === lock) wakeLock = null }
  } catch {
    if (running()) notice('Screen may lock. Keep Gym Timer visible.')
  } finally { wakePending = false }
}

function releaseScreen() {
  if ($('notice').textContent.startsWith('Screen ')) notice('')
  wakeLock?.release()
  wakeLock = null
}

function progress(key, value, total, finished) {
  $(key + 'Count').textContent = value + ' of ' + total
  const bar = $(key + 'Bar')
  // Large workouts use proportional progress instead of tiny individual bars.
  const count = total > 24 ? 1 : total
  bar.replaceChildren()
  for (let i = 1; i <= count; i++) {
    const part = document.createElement('i')
    if (total > 24) {
      const fraction = (value - (finished ? 0 : 1)) * 100 / total
      part.style.background = 'linear-gradient(to right,var(--accent) ' + fraction + '%,var(--line) 0)'
    } else if (i < value || (i === value && finished)) part.className = 'done'
    else if (i === value) part.className = 'current'
    bar.append(part)
  }
}

function controls() {
  $('active').hidden = !session
  $('setup').hidden = !!session
  $('library').disabled = !!session
  $('settings').hidden = !!session
  updater.render()
  $('remaining').hidden = !session || completed
  $('start').disabled = !!session && !completed
  $('start').classList.toggle('primary', !$('start').disabled)
  $('start').querySelector('span').textContent = completed ? 'Repeat' : 'Start'
  $('pause').disabled = !session || completed
  $('pause').classList.toggle('primary', !$('pause').disabled)
  $('pause').querySelector('span').textContent = session?.paused ? 'Resume' : 'Pause'
  $('pause').querySelector('use').setAttribute('href', session?.paused ? '#playIcon' : '#pauseIcon')
  $('stop').disabled = !session
  $('stop').querySelector('span').textContent = completed ? 'Done' : 'Stop'
  $('stop').querySelector('svg').style.display = completed ? 'none' : ''
}

let lastPhase
function render() {
  const { phase, next, left, totalLeft } = session.frame(Date.now(), (type, ms) => audio.play(type, ms))
  const s = state.draft
  if (!phase) {
    completed = true
    clearInterval(tick)
    releaseScreen()
    controls()
  }
  if (lastPhase !== phase) {
    lastPhase = phase
    progress('block', phase?.block ?? s.blocks, s.blocks, !phase || phase.name === 'Block break')
    progress('rep', phase?.rep ?? s.reps, s.reps, !phase || ['Rest', 'Block break'].includes(phase.name))
  }
  const name = session.paused && phase ? 'Paused' : phase?.name || 'Complete'
  if (main.dataset.phase !== name) main.dataset.phase = $('phase').textContent = name
  const remaining = clock(Math.ceil(totalLeft / 1000)) + ' left'
  if ($('remaining').textContent !== remaining) $('remaining').textContent = remaining
  showDuration('time', phase ? Math.ceil(left / 1000) : session.total / 1000)
  $('fill').style.transform = 'scaleX(' + (phase ? left / (phase.seconds * 1000) : 1) + ')'
  const label = completed ? 'Exercises completed' : session.paused ? 'Paused during' : 'Up next'
  const detail = completed ? String(s.blocks * s.reps) : session.paused ? phase.name :
    next ? next.name + '　' + clock(next.seconds) : 'Finish'
  if ($('nextLabel').textContent !== label) $('nextLabel').textContent = label
  if ($('next').textContent !== detail) $('next').textContent = detail
}

function run() {
  render()
  if (running()) {
    tick = setInterval(render, 60)
    keepAwake()
  }
}

$('start').onclick = () => {
  notice('')
  audio.unlock(state.volume, state.lower)
  completed = false
  session = new Session(state.draft, Date.now())
  controls()
  run()
}

function togglePause() {
  if (session.paused) {
    audio.unlock(state.volume, state.lower)
    session.resume(Date.now())
    run()
  } else {
    clearInterval(tick)
    session.pause(Date.now())
    audio.cancel()
    releaseScreen()
    render()
  }
  controls()
}
$('pause').onclick = togglePause
$('stop').onclick = () => {
  const resume = running()
  if (resume) togglePause()
  if (!completed && !confirm('Stop this workout and return to setup?')) {
    if (resume) togglePause()
    return
  }
  audio.cancel()
  session = null
  completed = false
  main.removeAttribute('data-phase')
  controls()
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && previewTimer) endPreview()
  if (!document.hidden && running()) {
    render()
    keepAwake()
    if (running()) audio.ctx?.resume().catch(() => notice('Tap Pause, then Resume to restore sound.'))
  }
})
if (!navigator.audioSession || !state.verified) state.lower = false
for (const [key, config] of Object.entries(fields)) makeField(key, config)
updateSetup()
const updater = updates({
  idle: () => !session || completed,
  prepare: () => {
    if (unsaved && !persist()) return false
    $('start').disabled = true
    return true
  },
  restore: controls
})
