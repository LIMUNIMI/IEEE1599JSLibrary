# Current-work handoff

## Open work

Review and test the playback reliability, DmITE refactor, documentation archive,
IIIF, and multi-score changes on `review-reliability-iiif`.
No pull request has been opened for this work. Do not commit, push, merge, or
publish further changes without approval. Verify the checkout before continuing.

## Open work: multiple notation panes

In `src/ui/score-pager.js`, `createScoreWorkspace()` composes
independently selected pagers with shared event highlighting and seeking, with
no fixed pane limit. The starter and embedded players default to one pane and
offer a second through **Compare a second score**. Notation, page, zoom and
focus are pane-local. DmITE was not changed; its Pause investigation is set
aside, not resolved. See [the score UI guide](docs/score-ui.md#comparing-notations)
for the API and [CHANGELOG.md](CHANGELOG.md) for user-visible changes.

The reported page-turn hold after clicking notes was reproduced and fixed:
following now protects only keyboard-visible note focus (`:focus-visible`),
not pointer-focused notes. Regression cases failed before the fix and pass
in installed Chrome on Windows and Edge, in both light DOM and shadow DOM.
All seven score UI tests, lint, type checking and docs build pass for this fix.
This does not change browser throttling of background or minimized tabs.

Relevant files: `src/ui/{score-pager,player-element}.js`,
`examples/starter/{index.html,main.js}`, and the corresponding browser tests.
Review and manually try two editions/parts from a local folder, then repeat
with served images/IIIF. No dependency or generated schema changes.

Current validation: 74 Node tests/schema check, lint, type checking,
declarations and docs build passed. A targeted browser run passed all 14
then-current score/starter/embed tests. Later reruns hit two clock-sensitive
starter failures: the native audio clock stopped advancing in both Edge and
Chromium. A standalone AudioContext with an active oscillator also advanced
only about 0.01 s over 0.7 s, without using library code. A Firefox rerun
stalled and was stopped. Repeat clock-dependent playback checks with a working
audio output; do not weaken the tests or change playback to mask this.
The final targeted run passed 12 tests for comparison, three-pane library
usage, focus/reflow, missing-score isolation, folder privacy, and embedding;
it intentionally did not rerun the clock-dependent cases.

## Open bug: DmITE first Pause

Reported: after loading DmITE and pressing Play, Pause has no effect until
the user changes instruments, restarts, or changes the active instrument.
Affected browser: unconfirmed. The reporter's early testing suggested Chrome,
but the failure has not been reproduced in any browser. No fix has been made.

Not reproduced so far with the shared assets in Playwright Edge (headless and
headed), Playwright Chrome, Firefox, or real Chrome over CDP with a fresh
profile, including a forced-suspended `AudioContext`. In every run all
`AudioBufferSourceNode`s stopped on Pause and the button returned to Play.
Code review found no path that restarts audio after
`SynchronizedMediaPlayer.pause()`, and the DmITE video views have no
`isBuffering`, so they cannot hold the transport in `buffering`.

Needed from the reporter: the exact symptom (label, audio, time), affected
browsers and versions, how assets are loaded and served, click timing, and
console output.

## Review pointers

- `src/media/synchronized-player.js` and `src/core/timeline.js`: serialized
  seeks and a snapshot of Spine order.
- `examples/starter/main.js`: score following after unavailable pages.
- `examples/dmite/{main,panels,preload,video-feeds}.js`: preloading and video
  lifecycle. Preserve the DmITE-only playback policy recorded in the
  [decision log](docs/architecture.md).
- `tools/docs/{releases,site}.js`: historical archive restore and private-asset
  exclusion.
- `src/adapters/iiif.js` and `src/ui/score-view.js`: advertised image sizes and
  explicit requests. The [score UI guide](docs/score-ui.md) defines the overlay
  coordinate contract; crop/rotation coordinate conversion is not automatic.

See [CHANGELOG.md](CHANGELOG.md) for the change summary. The review commit also
includes the user's ESLint, Marked, and Playwright Core development dependency
updates.

## Validation and remaining gaps

Before `827e99f`, 74 Node tests, schema check, lint, type checking, declaration
checks, and documentation build passed. The serial browser suite had 52 passes
and four skips for the unprepared optional La Catedral fixture. One parallel
run hit an embedding audio-timing assertion that passed in the serial run.
IIIF was tested against synthetic services, not a live institutional server.

## Resume on another machine

In a clone of the repository, run:

```sh
git fetch origin
git switch --track origin/review-reliability-iiif
pnpm install --frozen-lockfile
```

If the branch already exists locally, use `git switch review-reliability-iiif`
and `git merge --ff-only origin/review-reliability-iiif` before installing.
Use Node.js 26 LTS and the pnpm version pinned in `package.json`.
The shared DmITE assets belong in `examples/dmite/assets`. They are Git-ignored
and were not committed; do not include them in Git or GitHub Pages.

Review the branch diff and rerun `pnpm test` and `pnpm run test:browser`.
For manual testing, prioritize DmITE playback with the shared assets (angle
switching, instrument switching, and score-click seeks) and IIIF against the
intended server (advertised sizing, explicit cropping and rotation, and
overlay alignment).

Follow [AGENTS.md](AGENTS.md) for project rules. Replace or remove these entries
as review and testing are resolved; do not append a session history.
