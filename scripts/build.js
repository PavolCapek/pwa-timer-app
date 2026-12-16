import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync, rmSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()

// VERSION starts a release series. Count only app changes on main, so a retry
// of the same deployment or a documentation-only change keeps its number.
export function version() {
  const base = readFileSync('VERSION', 'utf8').trim()
  if (!/^\d+\.\d+\.\d+$/.test(base)) throw Error('Expected major.minor.patch in VERSION')
  const origin = git('log', '-1', '--first-parent', '--format=%H', '--', 'VERSION')
  if (!origin || git('show', origin + ':VERSION') !== base) return base
  const changes = git('rev-list', '--count', '--first-parent', origin + '..HEAD', '--', 'docs', 'scripts/build.js')
  const [major, minor, patch] = base.split('.')
  return [major, minor, Number(patch) + Number(changes)].join('.')
}

export function build(output, release) {
  mkdirSync(output, { recursive: true })
  const hashes = {}
  for (const name of readdirSync('docs').sort()) {
    if (name === 'sw.js' || name.startsWith('.')) continue
    let data = readFileSync('docs/' + name)
    if (name === 'index.html') data = data.toString().replace('content="development"', 'content="' + release + '"')
    writeFileSync(output + '/' + name, data)
    hashes[name === 'index.html' ? './' : './' + name] = createHash('sha256').update(data).digest('hex')
  }
  const worker = readFileSync('docs/sw.js', 'utf8')
  writeFileSync(output + '/sw.js', 'const release = ' + JSON.stringify({ version: release, hashes }) + '\n' + worker)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const release = version()
  rmSync('dist', { recursive: true, force: true })
  build('dist', release)
  console.log(release)
}
