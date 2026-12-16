import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { version, build } from '../scripts/build.js'

test('only app changes increment patches and a new series resets them', t => {
  const temp = mkdtempSync(tmpdir() + '/gym-releases-')
  const cwd = process.cwd()
  t.after(() => {
    process.chdir(cwd)
    rmSync(temp, { recursive: true, force: true })
  })
  process.chdir(temp)
  const git = (...args) => execFileSync('git', args)
  git('init', '-q', '-b', 'main')
  function commit(file, data) {
    writeFileSync(file, data)
    git('add', file)
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '-qm', file)
  }
  mkdirSync('docs')
  commit('VERSION', '1.1.0')
  assert.equal(version(), '1.1.0')
  commit('docs/app.js', 'test')
  commit('README.md', 'test')
  assert.equal(version(), '1.1.1')
  commit('docs/app.js', 'update')
  assert.equal(version(), '1.1.2')
  commit('VERSION', '1.2.0')
  assert.equal(version(), '1.2.0')
})

test('the rendered page and worker carry the same release', t => {
  const dir = mkdtempSync(tmpdir() + '/gym-build-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  build(dir, '1.2.3')
  assert.match(readFileSync(dir + '/index.html', 'utf8'), /name="app-version" content="1.2.3"/)
  const worker = readFileSync(dir + '/sw.js', 'utf8')
  assert.match(worker, /"version":"1.2.3"/)
  assert.match(worker, /"\.\/updates\.js":"[a-f0-9]{64}"/)
})
