# Tap Counter
This is the introductory iPhone PWA. The eventual timer requirements remain open.

## Development
Serve docs with `python3 -m http.server 8752 --directory docs` and open http://localhost:8752/. The inline UI in index.html stores the count in localStorage under tap-counter. The manifest and PNG icons support Home Screen installation. Increment cacheName in sw.js with each release. Close all app windows after the new worker downloads to activate it.

## Publishing and testing
GitHub Pages source is main /docs at https://pavolcapek.github.io/pwa-timer-app/. Local Chromium touch emulation passed increment, decrement, offline reload, reset cancellation and confirmation, and compact layout. Physical iPhone installation and offline relaunch remain to be checked.
