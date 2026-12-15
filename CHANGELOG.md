# Changelog

## Unreleased

- Keep automatic score-page following active after mouse/touch note seeking.
  Only keyboard-visible note focus holds the page for keyboard navigation.

- Add independently selectable score comparison panes with shared event
  highlighting and seeking. The library supports any number of panes; the
  starter and embedded players offer one score by default and an optional
  second beside it, with independent page navigation and zoom.

- Respect IIIF server size limits and advertised sizes when opening score
  images from `info.json`. Preserve explicit crop and rotation requests without
  fetching a full-image fallback.

- Establish the 0.1.0 alpha baseline as `0.1.0-alpha.1`, export `VERSION` and
  `RELEASE_CHANNEL`, and validate package/API/tag consistency.
- Build standalone versioned documentation snapshots with a selector in guides
  and API pages. Preserve released snapshots as GitHub Release archives and
  restore them before Pages deployment. Keep development at the existing URL.
- Verify production-only archive installation and document the zero-dependency
  core, optional Mediabunny peer, and development-only toolchain.

- Preload every angle of the audible DmITE instrument and switch its running
  audio sources by gain for immediate angle changes. Keep the old instrument
  playing while a replacement preloads. Anchor video synchronization at start
  and explicit seeks, allowing performance drift without video-driven audio
  pauses or repeated catch-up seeks.

- Fix DmITE videos falling behind or appearing stuck after angle, instrument
  and seek changes. Coordinate the panels with the synchronized audio
  transport, wait for decoder readiness before resuming, and keep existing
  panels at the score position while replacement recordings load. Drain
  queued frames to the frozen clock during rebuffering and show the final
  video frames when playback ends.

- Restyle the DmITE example after the original player: red header, score
  band, three side-by-side panels whose videos keep their aspect ratio and
  resize with the window, and a grey icon transport bar with a Melody/One
  note switch and help dialog. Replace the angle menu and compass with a
  dependency-free rotary knob overlaid on each video (pointer drag, snapping
  and keyboard slider), sized like the original jqWidgets knob.
- Serve `.css` files in the browser test harness so example layouts are
  covered by the browser tests.

- Restyle the documentation site, API reference and starter player with the
  IEEE 1599 visual identity (orange, cream and slate palette, PT Sans when
  installed locally), with a matching dark scheme and no external font loads.

- Add local folder loading to the general starter player on the documentation
  site, with XML selection, score following and recording switching. Folder
  mode uses only selected files, blocks remote references, stores nothing
  persistently and releases files and image URLs on Clear or navigation.
  Reuse the DmITE asset resolver and link the player from the site navigation.

- Add `pnpm run test:corpus`, which checks a local, git-ignored corpus of
  IEEE 1599 documents in a real browser. It checks DTD validity, round-trips,
  player projection and timelines, and whether referenced images, audio and
  video exist and can be decoded. It fetches only files named by `file_name`
  and writes a private report to `corpus-report/`.
- Normalize graphic event rectangles with swapped corners, with a projection
  warning, instead of rejecting the whole document.
- Read `hpos`/`timing` values of `NULL` in any case as absent, and read a
  `track_indexing` without `timing_type` as seconds, with a warning, as legacy
  players did.
- Support repeated sections. A timeline may map one Spine event to several
  times instead of throwing "Duplicate track event"; exact duplicates are
  collapsed. `resolve(id, occurrence)` returns `occurrence`, and the new
  `occurrenceAt(id, time)` lets players and the DmITE example keep the
  current repeat when switching recordings.
- The corpus checker names the real format of mislabelled images (for example
  TIFF data in a `.jpg`) and flags audio too large to decode whole.
- Document the live GitHub Pages site and ignore `examples/assets/`.

- Fix synchronized seek and refill races, including a seek to the end that
  previously restarted playback. Clear decoded buffers on disposal and
  bound streaming PCM transfers after preroll trimming. Streaming no longer
  waits for reader EOF at the declared duration.
- Honor legacy XML encodings, preserve comment and instruction order around
  DOCTYPE, and ignore declaration-like text in comments and CDATA. Normalize
  references and optional offsets and warn when skipping unsupported score
  units or track time bases.
- Protect the current DmITE video feed from stale requests, let users pause
  embedding startup, and preserve usable keyboard focus at score boundaries
  without rewriting unchanged highlights.
- Serialize overlapping asynchronous audio seeks so the latest seek determines
  both the audio and video position. Snapshot timeline Spine order, recover
  starter-player score following when a local page cannot load, and keep
  historical documentation archives independent of the current example
  allowlist while rejecting private asset directories.
- Require all three DmITE video feeds and rendered frames before browser tests
  consider the player ready. Extract angle preloading, panel wiring and video
  feed lifecycle into focused example modules without changing the interface.
- Include the public inspector sample in the generated site. Gate Pages and
  tagged releases on browser and artifact checks; add synthetic cross-origin
  MP4 range, H.264 and AAC decode evidence.

- Add experimental bounded single-track native AudioDecoder/AudioWorklet
  streaming, with transferable PCM, backpressure, seek/preroll, starvation
  recovery and explicit unsupported-rate/codec errors. No streaming resampler,
  rate changes, audio groups or HTML playback fallback are introduced.
- Add `createScorePager()` with page controls, zoom/scroll, event cursor,
  theme variables and roving keyboard focus. Preserve `createScoreView()`
  with additional readiness and image-error reporting.
- Support IIIF Image API 2/3 `info.json` sources in notational
  `graphic_instance/@file_name`, preserving original image-pixel event
  coordinates. No DTD extension, Presentation API or other notation adapter.
- Add explicit `defineIEEE1599Player()` registration for an isolated
  `<ieee1599-player>` component with lazy buffered audio, score navigation,
  load/transport events and cleanup on disconnect, plus embedding and
  synthetic-streaming examples and guides.
- Add `createSynchronizedMediaPlayer()` to coordinate aligned video-view
  callbacks with a required buffered-audio transport clock. The host primes
  views before play/seek and calls `present()` from its render loop; views can
  signal starvation to pause/rebuffer the audio group. It forwards transport
  events and can bind to the framework-free transport controls. Video-only
  clocks and general WebCodecs playback remain out of scope.
- Run browser tests in Playwright Chromium, Firefox and WebKit, and upload
  per-engine evidence from synthetic WAV decode and WebCodecs codec-configuration
  probes. These tests do not establish mobile-device or real-file codec support.
- Generate TypeScript declaration files and compile a consumer type fixture;
  create a curated GitHub Release archive from matching `v<version>` tags.
  npm publication remains disabled.
- Add the [Build your own player](docs/build-your-player.md) guide for
  musicologists and other non-developers, with a commented starter player
  (`examples/starter/`) that follows the score, turns pages, seeks from score
  clicks and switches recordings at the same score event. Its
  `materials/` folder is ignored by Git.
- Add `pnpm run serve` (`tools/serve.js`), a dependency-free localhost-only
  static server with byte-range support, and use it instead of Python in the
  documentation.
- Recommend Node.js 26 LTS and use it in the documentation workflow;
  verify the toolchain with Node.js 26.13.1.
- Migrate JavaScript dependency management, scripts and CI from npm to pnpm,
  with a pinned package-manager version and frozen lockfile installs. Use uv
  for any future Python dependency tooling; no pip usage currently exists.
- Build the JSDoc API with TypeDoc alongside the guides and asset-free
  examples. GitHub Actions uploads a preview artifact on `main` by default;
  GitHub Pages deployment is opt-in.
- Add a framework-free DmITE listening example: private-folder or local HTTP
  assets, three instrument/angle panels, predecoded Web Audio, score following,
  page navigation, event-based switching, Melody/One Note playback, and optional
  synchronized MP4/QuickTime canvas feeds through native WebCodecs.
- Share the example canvas renderer with La Catedral.
- Record confirmed media decisions: no HTML media fallback, and read-only
  media access without transcoding, remuxing or encoding.
- Select Mediabunny as the optional read-only MP4/MOV demuxer, and accept
  that formats without native browser decoding are reported as unsupported.
- Add an optional Mediabunny adapter subpath that accepts host-provided modules,
  exposes MP4/QuickTime track metadata and encoded packets, and never writes or
  transforms media. Keep Mediabunny optional and out of the package root import.
