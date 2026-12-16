const $ = id => document.getElementById(id)
const current = document.querySelector('meta[name=app-version]').content
const checkKey = 'gym-timer.last-check'
const interval = 15 * 60 * 1000

function describeCheck(time) {
  if (!time) return 'Never'
  const date = new Date(time)
  const day = date.toDateString() === new Date().toDateString() ? 'Today' :
    date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  return day + ' ' + date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

function workerVersion(worker) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel()
    const timeout = setTimeout(() => {
      channel.port1.close()
      reject(new Error('Worker did not reply'))
    }, 5000)
    channel.port1.onmessage = event => {
      clearTimeout(timeout)
      channel.port1.close()
      resolve(event.data)
    }
    worker.postMessage('version', [channel.port2])
  })
}

export function updates({ idle, prepare, restore }) {
  const sw = navigator.serviceWorker
  let registration, lastCheck, lastAttempt = 0, status = ''
  let checking = false, applying = false, available = '', activationTimer
  try { lastCheck = Number(localStorage.getItem(checkKey)) } catch {}

  function render() {
    $('updateBanner').hidden = !available || !idle()
    $('available').textContent = available
    $('applyUpdate').disabled = applying
    $('applyUpdate').textContent = applying ? 'Updating…' : 'Update'
    const button = $('checkUpdate')
    if (!button) return
    $('version').textContent = current
    $('checked').textContent = describeCheck(lastCheck)
    $('updateStatus').textContent = status
    button.textContent = applying ? 'Updating…' : available ? 'Update to ' + available :
      checking ? 'Checking…' : 'Check for updates'
    button.disabled = applying || (!available && checking) || !sw || current === 'development'
    button.classList.toggle('primary', !!available)
    button.onclick = available ? apply : check
  }

  function success() {
    lastCheck = Date.now()
    try { localStorage.setItem(checkKey, lastCheck) } catch {}
    status = available ? 'Update ready' : 'You’re up to date'
  }

  function failed() {
    status = navigator.onLine ? 'Couldn’t check for updates. Try again.' : 'Offline. Try again when connected.'
    render()
  }

  // A registration can already be waiting when the app is opened. Also
  // observe installs initiated by the browser or a second window.
  async function inspect(worker) {
    if (!worker) return
    const version = await workerVersion(worker)
    if (worker.state === 'redundant') return
    available = version === current ? '' : version
    if (available) status = 'Update ready'
    render()
  }

  function watch(worker) {
    if (!worker) return
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed') inspect(worker).catch(failed)
      if (worker.state === 'redundant' && !registration.waiting) {
        status = 'Download failed. Your current version is still available.'
        render()
      }
    })
  }

  async function check() {
    if (checking || applying) return
    lastAttempt = Date.now()
    checking = true
    status = ''
    render()
    try {
      if (!registration) {
        registration = await sw.register('./sw.js', { updateViaCache: 'none' })
        registration.addEventListener('updatefound', () => watch(registration.installing))
        watch(registration.installing)
      }
      if (registration.waiting) {
        await inspect(registration.waiting)
        return
      }
      if (!registration.installing) await registration.update()
      const worker = registration.installing
      if (worker) {
        await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error('Download timed out')), 30000)
          worker.addEventListener('statechange', () => {
            if (worker.state !== 'installing') {
              clearTimeout(timeout)
              resolve()
            }
          })
        })
        if (worker.state === 'redundant') {
          status = 'Download failed. Your current version is still available.'
          return
        }
      }
      await inspect(registration.waiting || registration.active || worker)
      success()
    } catch {
      failed()
    } finally {
      checking = false
      render()
    }
  }

  function reload() {
    if (applying && idle()) location.reload()
  }

  function apply() {
    if (!idle() || !available || applying) return
    if (!prepare()) {
      status = 'Could not save your settings. Update postponed.'
      render()
      return
    }
    applying = true
    render()
    if (!registration.waiting) {
      // Another window may already have activated this release.
      reload()
      return
    }
    activationTimer = setTimeout(() => {
      applying = false
      status = 'Update timed out. Try again.'
      restore()
    }, 10000)
    registration.waiting.postMessage('activate')
  }

  $('applyUpdate').onclick = apply
  if (sw && current !== 'development') {
    sw.addEventListener('controllerchange', () => {
      if (applying) {
        clearTimeout(activationTimer)
        reload()
      } else {
        inspect(sw.controller).catch(failed)
      }
    })
    function foreground() {
      if (!document.hidden && Date.now() - lastAttempt >= interval) check()
    }
    document.addEventListener('visibilitychange', foreground)
    window.addEventListener('pageshow', foreground)
    window.addEventListener('online', check)
    check()
  } else {
    status = 'Updates unavailable here.'
  }
  return { render }
}
