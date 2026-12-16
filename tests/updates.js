import { chromium, webkit } from 'playwright'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { build } from '../scripts/build.js'

const root = mkdtempSync(tmpdir() + '/gym-updates-')
const types = { js: 'text/javascript', css: 'text/css', html: 'text/html', png: 'image/png', webmanifest: 'application/manifest+json' }
let release, broken
const server = createServer((req, res) => {
  const match = req.url.match(/^\/gym\/([a-z0-9.]+)?(?:\?.*)?$/)
  if (!match) return res.writeHead(404).end()
  const file = match[1] || 'index.html'
  const data = release === 'old' ? execFileSync('git', ['show', '004281f:docs/' + file]) :
    readFileSync(root + '/' + release + '/' + file)
  res.writeHead(200, { 'Content-Type': types[file.split('.').pop()], 'Cache-Control': 'no-store' })
  res.end(broken && file === 'style.css' ? 'wrong release' : data)
})

async function exercise(engine, url) {
  const browser = await engine.launch()
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  page.setDefaultTimeout(9000)
  const tap = id => page.tap('#' + id)
  const status = text => page.waitForFunction(t => document.querySelector('#updateStatus')?.textContent.includes(t), text)
  const loaded = version => page.waitForFunction(v =>
    document.querySelector('meta[name=app-version]')?.content === v && document.querySelector('#work'), version)
  const ready = () => page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
  const shot = name => page.screenshot({ path: 'output/playwright/' + engine.name() + '-' + name + '.png' })
  try {
    release = 'old'
    broken = false
    await page.goto(url)
    await ready()
    await tap('work')
    await page.fill('#work','25')
    await page.press('#work','Enter')
    await tap('saveAs')
    await page.fill('#panel input', 'Gym')
    await page.tap('#panel .primary')
    release = '1.1.0'
    await page.evaluate(async () => {
      window.changed = false
      navigator.serviceWorker.oncontrollerchange = () => { window.changed = true }
      await (await navigator.serviceWorker.ready).update()
    })
    await page.waitForFunction(() => window.changed)
    await ready()
    await page.reload()
    await loaded(release)
    await tap('settings')
    await status('up to date')
    await shot('settings')
    // A partially propagated release must fail without replacing the old cache.
    broken = true
    release = '1.1.1'
    await tap('checkUpdate')
    await page.waitForFunction(() => /failed|Couldn/.test(document.querySelector('#updateStatus').textContent))
    assert(await page.isHidden('#updateBanner'))
    assert(await page.evaluate(() => caches.has('pwa-timer-app-1.1.0')))
    await tap('close')
    broken = false
    await tap('start')
    // Simulate returning to the foreground after the 15 minute throttle.
    await page.evaluate(() => {
      const now = Date.now
      Date.now = () => now() + 16 * 60 * 1000
      document.dispatchEvent(new Event('visibilitychange'))
      Date.now = now
    })
    await page.waitForFunction(() => document.getElementById('available').textContent === '1.1.1')
    assert(await page.isHidden('#updateBanner'))
    await tap('pause')
    assert(await page.isHidden('#updateBanner'))
    assert.equal(await page.textContent('#phase'),'Paused')
    page.once('dialog', d => d.accept())
    await tap('stop')
    await page.waitForSelector('#updateBanner')
    await shot('ready')
    await page.setViewportSize({ width: 320, height: 568 })
    await shot('compact')
    await page.setViewportSize({ width: 390, height: 844 })
    await tap('applyUpdate')
    await loaded(release)
    assert.equal(await page.textContent('#name'), 'Gym')
    assert.equal(await page.inputValue('#work'), '25 s')
    await tap('settings')
    await status('up to date')
    assert.equal(await page.textContent('#version'), release)
    release = '1.1.2'
    await tap('checkUpdate')
    await status('Update ready')
    await shot('update')
    await tap('checkUpdate')
    await loaded(release)
    assert.equal(await page.textContent('#name'), 'Gym')
    // A version downloaded by a second window must not reload the running one.
    const other = await page.context().newPage()
    await other.goto(url)
    await other.tap('#start')
    await other.tap('#pause')
    await tap('settings')
    await status('up to date')
    release = '1.1.3'
    await tap('checkUpdate')
    await status('Update ready')
    await tap('checkUpdate')
    await loaded(release)
    assert.equal(await other.textContent('#phase'), 'Paused')
    assert(await other.isHidden('#updateBanner'))
    await other.close()
    assert.deepEqual(errors, [])
    console.log(engine.name(), 'PASS migration, bad asset, foreground, running/paused deferral, both update buttons and preset retention')
  } catch (error) {
    console.error(await page.locator('body').innerText(), errors)
    throw error
  } finally { await browser.close() }
}

try {
  mkdirSync('output/playwright', { recursive: true })
  for (const version of ['1.1.0','1.1.1','1.1.2','1.1.3']) build(root + '/' + version, version)
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  for (const engine of [chromium, webkit]) await exercise(engine, 'http://127.0.0.1:' + server.address().port + '/gym/')
} finally {
  server.close()
  rmSync(root, { recursive: true, force: true })
}
