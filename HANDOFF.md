# Current-work handoff

## Open work

Review and test the playback reliability, DmITE refactor, documentation archive,
and IIIF changes pushed on `review-reliability-iiif` at commit `827e99f`.
No pull request has been opened for this work. Do not commit, push, merge, or
publish further changes without approval. Verify the checkout before continuing.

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
