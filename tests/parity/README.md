# Parity harness

Proves a change didn't move any number or word users see, by comparing recorded snapshots
(`tests/parity/golden/`, captured when the touch, keyboard and print fixes were merged) with snapshots from the current build. When they were recorded,
every figure was still identical to the original app's (commit 043fa2a); only on-screen text had changed.

1. `npm run parity:serve` (serves the repo on http://localhost:8765 and saves snapshots)
2. `npm run build:debug` (writes `build/debug.html` with the `window.__bb` debug handle)
3. In a browser at `http://localhost:8765/build/debug.html`, clear storage and reload, then run:
   `(await import('/tests/parity/capture.js?' + Date.now())).startSuite('build/parity')`
   and wait for `window.__runDone`.
4. `node tests/parity/compare.mjs tests/parity/golden build/parity` and, if you have the chapel fixture,
   `node tests/parity/compare.mjs tests/parity/fixtures/golden build/parity-fixtures`.

To re-record the golden after a deliberate change: compare first and check that only what you meant to change differs,
then follow steps 1 to 3 with `startSuite('tests/parity/golden')` and delete the `_runlog.json` it leaves there.
`npm run parity:baseline` still rebuilds the original app as `build/baseline.html`, to compare figures with. `tests/parity/fixtures/` holds the user's own files and is git-ignored.
