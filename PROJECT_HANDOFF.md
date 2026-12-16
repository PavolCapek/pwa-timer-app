# Gym Timer

## Purpose and deployment
An offline iPhone interval timer at https://pavolcapek.github.io/pwa-timer-app/. GitHub Pages serves main /docs with no build step. This replaces Tap Counter at the same URL. Keep the start URL and service worker scope stable. Increment cacheName in docs/sw.js and include every runtime file in the shell on each release. Counter v1 upgrades immediately on worker activation, then needs a reload. Future updates wait for open clients to close.

## Behaviour
- The single card switches from setup to a large countdown. Full body defaults to 10 seconds ready, three identical blocks of eight 40-second exercises with 20 seconds between them, 60 seconds between blocks, 25:10 total. No rest after the final exercise.
- docs/timer.js builds a timestamp-based schedule. Work starts with a synthesized gong. Beeps warn at 5/4/3/2/1 seconds or once at 10 and twice at 5, followed by a long finish beep. Rest has no warning cues. Pause cancels queued audio.
- Named workouts, selected index, current edits and global audio settings live in localStorage under gym-timer.v1. The old tap-counter key is untouched. No account, sync, history or in-progress recovery after a full reload.
- Keep the PWA visible. It requests a screen wake lock. Web Audio uses ambient mixing. Sounds offers a comparison on browsers with audioSession. Only explicit listener confirmation enables a transient audio request during cues. iOS controls the actual effect.

## Development and verification
Serve locally with `python3 -m http.server 8752 --directory docs`. Run `npm ci`, `npx playwright install chromium webkit`, `npm test` and `node tests/browser.cjs`. The browser tests use the original Git commit 7adfcb4 to simulate an upgrade, then disconnect the local server. Pass the Pages URL as the first argument to test the published version with a fresh browser profile.
The v2 release passed seven timing tests and local Chromium and WebKit upgrades. Both browsers passed live Pages checks for preset management, waveform generation, compact layouts and offline reloads through a full short workout. In the live WebKit test, a loopback proxy disconnects the test browser before reloading. All 11 published files matched the repository. Physical iPhone checks remain for Home Screen update, wake lock, offline relaunch, audible cues over Apple Music and music lowering.
