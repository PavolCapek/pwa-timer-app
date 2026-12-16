# Gym Timer

## Purpose and deployment
Gym Timer is an offline iPhone PWA at https://pavolcapek.github.io/pwa-timer-app/. GitHub Actions publishes dist/ from main using .github/workflows/pages.yml. Keep Pages in workflow mode, the same start URL and service worker scope. The previous timer is 1.0.0 (004281f). In-app updates start with 1.1.0.

## Unreleased sound choices
Keep feature/sound-choices off main until the user requests publication. The live release is 1.1.0. Sounds now offers five start gongs and five end beeps. Each selection previews automatically and is saved globally in gym-timer.v1. Missing or unknown gong/beep IDs fall back to classic. Timing remains per workout. Local Chromium and WebKit tests cover the synthesized waveforms, previews, switching workouts and offline retention. Physical iPhone listening remains unverified.

## Releases and updates
- VERSION sets the base for a release series. Raise it for major/minor changes. The build counts subsequent first-parent commits touching docs/ or scripts/build.js as patch increments. Use a full clone. CI tests, builds, deploys to Pages and tags each successful release. Do not edit dist/ or manually bump the cache.
- The build injects the version into HTML and the worker, which checks every app file against its SHA-256 digest before installing. Only legacy v1/v2 caches trigger immediate migration. Existing installations may need a second launch after fetching the first upgrade.
- Automatic checks run on launch, reconnect and foreground after 15 minutes. Settings shows the version, last successful check and manual check. Updates wait while running or paused. Only the requesting idle window reloads on activation. Closing all windows also lets a waiting worker activate.

## Behaviour
- The single card switches from setup to a large countdown. Full body defaults to 10 seconds ready, three identical blocks of eight 40-second exercises with 20 seconds between them, 60 seconds between blocks, 25:10 total. No rest after the final exercise.
- docs/timer.js builds a timestamp-based schedule. Work starts with a synthesized gong. Beeps warn at 5/4/3/2/1 seconds or once at 10 and twice at 5, followed by a long finish beep. Rest has no warning cues. Pause cancels queued audio.
- Named workouts, selected index, current edits and global audio settings live in localStorage under gym-timer.v1. The old tap-counter key is untouched. No account, sync, history or in-progress recovery after a full reload.
- Keep the PWA visible. It requests a screen wake lock. Web Audio uses ambient mixing. Settings → Gong, beeps and music offers a comparison on browsers with audioSession. Only explicit listener confirmation enables a transient audio request during cues. iOS controls the actual effect.

## Development and verification
Run `npm run build` then `python3 -m http.server 8752 --directory dist`. Raw docs/ is a development preview without the updater. If the default npm cache is unwritable, use `npm --cache "$PWD/output/npm" ...`.

Use `npm ci`, `npx playwright install chromium webkit`, `npm test`, `node tests/updates.js` and `node tests/browser.cjs`. Pass the Pages URL to the last command for published-site checks. Local browser tests use legacy commits 7adfcb4 and 004281f. Update tests simulate releases in temporary directories, failed downloads, two windows, workout deferral and retention of saved workouts. Live WebKit offline testing disconnects a loopback proxy. Physical iPhone checks remain for Home Screen update, wake lock, offline relaunch, audible cues over Apple Music and music lowering.
