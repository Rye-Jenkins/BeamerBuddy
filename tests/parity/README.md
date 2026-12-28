# Parity harness

Proves a change didn't move any number or word users see, by comparing recorded snapshots (`tests/parity/golden/`)
with snapshots from the current build. The golden was first captured from the original app (commit 043fa2a) and
re-recorded on 2026-12-28 for the new on-screen wording: every figure matched the original exactly.

1. `npm run parity:serve` (serves the repo on http://localhost:8765 and saves snapshots)
2. `npm run build:debug` (writes `build/debug.html` with the `window.__bb` debug handle)
3. In a browser at `http://localhost:8765/build/debug.html`, clear storage and reload, then run:
   `(await import('/tests/parity/capture.js?' + Date.now())).startSuite('build/parity')`
   and wait for `window.__runDone`.
4. `node tests/parity/compare.mjs tests/parity/golden build/parity` and, if you have the chapel fixture,
   `node tests/parity/compare.mjs tests/parity/fixtures/golden build/parity-fixtures`.

To re-record the golden after a deliberate change of wording: first check that only `.text` differs, then run step 3 with
`startSuite('tests/parity/golden')`. `npm run parity:baseline` still rebuilds the original app (`build/baseline.html`)
for comparing figures with it. `tests/parity/fixtures/` holds the user's own files and is git-ignored.
