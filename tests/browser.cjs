const { chromium, webkit } = require('playwright')
const assert = require('node:assert/strict')
const http = require('node:http')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')

const types = { js: 'text/javascript', css: 'text/css', html: 'text/html', png: 'image/png', webmanifest: 'application/manifest+json' }
let old = false, offline = false
const server = http.createServer((req, res) => {
  if (offline) return req.socket.destroy()
  const match = req.url.split("?")[0].match(/^\/pwa-timer-app\/([a-z0-9.]+)?$/)
  if (!match) return res.writeHead(404).end()
  const file = (old ? 'docs/' : 'dist/') + (match[1] || 'index.html')
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return res.writeHead(404).end()
  const data = old ? execFileSync('git', ['show', '7adfcb4:' + file]) : fs.readFileSync(file)
  res.writeHead(200, { 'Content-Type': types[file.split('.').pop()], 'Cache-Control': 'no-cache' })
  res.end(data)
})

async function exercise(engine, url, upgrade) {
  // WebKit's offline emulation blocks navigation before the service worker.
  // For the live site cut the HTTPS connection outside the browser instead.
  const sockets = new Set()
  let proxy
  if (!upgrade && engine === webkit) {
    const host = new URL(url).hostname
    proxy = http.createServer()
    proxy.on('connect', (request, client, head) => {
      if (request.url !== host + ':443') return client.destroy()
      const upstream = require('node:net').connect(443, host, () => {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
        upstream.write(head)
        client.pipe(upstream).pipe(client)
      })
      for (const socket of [client, upstream]) {
        sockets.add(socket)
        socket.on('error', () => socket.destroy())
        socket.on('close', () => sockets.delete(socket))
      }
    })
    await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve))
  }
  const browser = await engine.launch(proxy ? { proxy: { server: 'http://127.0.0.1:' + proxy.address().port } } : {})
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    const errors = []
    page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
    page.setDefaultTimeout(6000)
    const tap = selector => page.tap(selector)
    const text = selector => page.textContent(selector)
    const input = async (id, value) => {
      await page.fill('#' + id, String(value))
      await page.press('#' + id, 'Enter')
    }
    const ready = () => page.waitForFunction(() => !!navigator.serviceWorker.controller)
    offline = false
    old = upgrade
    await page.goto(url)
    await ready()
    if (upgrade) {
      await tap('#add')
      old = false
      await page.evaluate(async () => {
        const updated = new Promise((resolve, reject) => {
          navigator.serviceWorker.addEventListener('controllerchange', () => resolve(true), { once: true })
          setTimeout(() => reject(new Error('Update timed out')), 12000)
        })
        await (await navigator.serviceWorker.ready).update()
        return updated
      })
      await ready()
      await page.reload()
      assert.equal(await page.evaluate(() => localStorage.getItem('tap-counter')), '1')
    }
    assert.equal(await page.title(), 'Gym Timer')
    assert.equal(await text('#duration'), '25:10')
    // Render the actual cue waveforms without a speaker or a microphone.
    const signals = await page.evaluate(async () => {
      const { Sounds, gongs, beeps } = await import('./audio.js')
      const preferences = {}
      const audio = new Sounds(message => { throw Error(message) }, preferences)
      const rate = 44100
      const events = []
      function schedule(type, delay) {
        audio.play(type, delay)
        events.push({ type, delay })
      }
      audio.ctx = new OfflineAudioContext(1, 16 * rate, rate)
      audio.master = audio.ctx.createGain()
      audio.master.connect(audio.ctx.destination)
      audio.volume(100)
      Object.keys(gongs).forEach((id, i) => {
        preferences.gong = id
        schedule('gong', i * 1800)
      })
      Object.keys(beeps).forEach((id, i) => {
        preferences.beep = id
        schedule('short', 9000 + i * 1300)
        schedule('long', 9400 + i * 1300)
      })
      const pcm = (await audio.ctx.startRendering()).getChannelData(0)
      return events.map(({ type, delay }, i) => {
        const samples = pcm.subarray(delay * rate / 1000, (events[i + 1]?.delay ?? 16000) * rate / 1000)
        let peak = 0, last = 0, crossings = 0
        for (let j = 0; j < samples.length; j++) {
          peak = Math.max(peak, Math.abs(samples[j]))
          if (Math.abs(samples[j]) > .001) last = j / rate
          if (samples[j] > 0 && samples[j - 1] <= 0) crossings++
        }
        return { type, peak, last, crossings }
      })
    })
    for (const type of ['gong', 'short', 'long']) {
      const voices = signals.filter(s => s.type === type)
      assert.equal(new Set(voices.map(s => s.crossings)).size, 5, 'Expected distinct ' + type + ' sounds')
      assert(voices.every(s => s.peak > .05 && s.peak < 1))
      if (type === 'short') assert(voices.every(s => s.last < .18), 'Double beep must remain distinct')
      if (type === 'long') assert(voices.every(s => s.last > .6))
    }
    await tap('#start')
    assert.equal(await text('#phase'), 'Get ready')
    page.once('dialog', d => d.accept())
    await tap('#stop')
    for (const [width, height] of [[320,568],[375,667],[390,844]]) {
      await page.setViewportSize({ width, height })
      const size = await page.evaluate(() => [document.body.scrollWidth, document.body.scrollHeight, document.getElementById('notice').textContent])
      assert(size[0] <= width && size[1] <= height, width + 'x' + height + ' overflow ' + size)
    }
    await tap('[aria-label="Increase Repetitions"]')
    assert.equal(await text('#duration'), '28:10')
    await input('reps',2)
    await input('work',2)
    await input('rest',1)
    await input('gap',1)
    await input('ready',0)
    await input('blocks',2)
    assert.equal(await text('#duration'), '00:11')
    await tap('#settings')
    await page.waitForFunction(() => !document.getElementById('checkUpdate').disabled)
    assert.match(await text('#version'), /^\d+\.\d+\.\d+$/)
    await tap('#checkUpdate')
    await page.waitForFunction(() => document.getElementById('updateStatus').textContent.includes('up to date'))
    await tap('#openSounds')
    assert.equal(await page.inputValue('#gong'), 'classic')
    assert.equal(await page.inputValue('#beep'), 'classic')
    await page.selectOption('#gong', 'bronze')
    assert(await page.isVisible('[data-test=gong].playing'))
    await page.selectOption('#beep', 'chirp')
    assert(await page.isVisible('[data-test=beep].playing'))
    assert(await page.isHidden('[data-test=gong].playing'))
    await tap('[data-test=beep]')
    assert(await page.isHidden('.playing'))
    await tap('[data-test=gong]')
    await tap('[name=pattern][value=split]')
    await tap('[data-test=split]')
    await tap('#close')
    await tap('#saveAs')
    await page.fill('#panel input','Intervals')
    await tap('#panel .primary')
    assert.equal(await text('#name'), 'Intervals')
    await tap('#library')
    await tap('.choice:first-child')
    assert.equal(await text('#name'), 'Full body')
    await tap('#library')
    await tap('[aria-label="Manage Intervals"]')
    await page.getByText('Duplicate', { exact: true }).tap()
    await tap('#panel .primary')
    assert.equal(await text('#name'), 'Intervals copy')
    await tap('#library')
    await tap('[aria-label="Manage Intervals copy"]')
    await page.getByText('Rename', { exact: true }).tap()
    await page.fill('#panel input', 'Extra')
    await tap('#panel .primary')
    await tap('[aria-label="Manage Extra"]')
    page.once('dialog', d => d.accept())
    await tap('#panel .danger')
    await tap('#library')
    await page.getByText('Intervals', { exact: false }).first().tap()
    assert.equal(await text('#name'), 'Intervals')
    assert(await page.evaluate(async () => {
      const cache = await caches.open('pwa-timer-app-' + document.querySelector('meta[name=app-version]').content)
      return (await cache.keys()).length === 11 && !(await caches.has('pwa-timer-app-v1'))
    }))
    if (upgrade) offline = true
    else if (engine === chromium) await page.context().setOffline(true)
    else {
      assert(sockets.size, 'WebKit did not connect through the test proxy')
      proxy.close()
      for (const socket of sockets) socket.destroy()
      const connected = await page.evaluate(async () => {
        try {
          await fetch('/?network-check=' + Date.now(), { cache: 'no-store' })
          return true
        } catch { return false }
      })
      assert(!connected, 'Network remained available')
    }
    await page.reload()
    assert.equal(await text('#name'), 'Intervals')
    assert.equal(await text('#patternName'), '10 and 5 sec')
    await tap('#pattern')
    assert.equal(await page.inputValue('#gong'), 'bronze')
    assert.equal(await page.inputValue('#beep'), 'chirp')
    await tap('[data-test=all]')
    assert(await page.isVisible('[data-test=all].playing'))
    await tap('#close')
    await tap('[aria-label="Increase Work"]')
    await tap('#save')
    await page.reload()
    assert.equal(await text('#duration'), '00:15')
    await tap('[aria-label="Decrease Work"]')
    await tap('#start')
    await tap('#pause')
    const frozen = await text('#time')
    await page.waitForTimeout(1100)
    assert.equal(await text('#time'), frozen)
    await tap('#pause')
    page.once('dialog', d => d.dismiss())
    await tap('#stop')
    assert.equal(await text('#phase'), 'Work')
    page.once('dialog', d => d.accept())
    await tap('#stop')
    await tap('#start')
    for (const phase of ['Rest','Work','Block break','Work','Rest','Work','Complete']) {
      await page.waitForFunction(name => document.getElementById('phase').textContent === name, phase)
    }
    assert.equal(await text('#time'), '00:11')
    await tap('#start')
    assert.equal(await text('#phase'), 'Work')
    await tap('#pause')
    page.once('dialog', d => d.accept())
    await tap('#stop')
    assert(await page.isVisible('#setup'))
    assert.deepEqual(errors, [])
    console.log(engine.name(), url, upgrade ? 'upgrade + offline' : 'offline', 'PASS')
  } finally {
    await browser.close()
    if (proxy?.listening) proxy.close()
    for (const socket of sockets) socket.destroy()
  }
}

;(async () => {
  let url = process.argv[2]
  if (!url) {
    execFileSync(process.execPath, ['scripts/build.js'])
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    url = 'http://127.0.0.1:' + server.address().port + '/pwa-timer-app/'
  }
  try {
    for (const engine of [chromium, webkit]) await exercise(engine, url, !process.argv[2])
  } finally { server.close() }
})().catch(err => { console.error(err); process.exitCode = 1 })
