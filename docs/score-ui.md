# Score presentation, IIIF and embedding

The optional UI modules are framework-free and do not enter the core import.
They render already encoded score images; they do not engrave the LOS,
synthesize music or introduce HTML media playback.

## Pager, zoom and following

```js
import { createScorePager } from 'ieee1599jslibrary/ui/score-pager.js';

const score = createScorePager({
  container: document.querySelector('#score'),
  pages: projection.graphicInstances[0].pages,
  onSeek: (ref) => player.seek(timeline.resolve(ref).time)
});
await score.ready; // Current page only; no eager download of every score image.
score.setZoom(1.5); // 0.5-4 times the viewport width.
score.showPage(0); // Zero-based index.
// In your render loop: read the transport clock; never advance it here.
score.highlight(timeline.eventsAt(player.currentTime), {
  follow: player.state === 'playing',
  scroll: false // Opt into scrolling the highlighted event into view.
});
// Later:
score.dispose();
```

The pager provides previous/next buttons, a page status and a labelled zoom
slider. The focusable score viewport supports Page Up/Page Down. Score
rectangles use roving focus: Tab enters the event list, arrow keys move between
events in document order, Home/End reach its ends, and Enter/Space seeks.
Highlighting never transfers keyboard focus. Automatic page following is
temporarily held while a score event has keyboard-visible focus, so the focused
target is not removed. Clicking a note with a pointer does not hold following;
manual navigation is independent from playback.

`createScoreView()` remains available for a single page. It now also exposes
`ready`, `setZoom()` and `scrollToCurrent()`. Its cursor marks the left edge of
the first current event and moves at event boundaries; it is **not** a
continuous engraved-note playhead. Simultaneous events are all highlighted.
Image/network failures appear in an alert and reject `ready`.

CSS custom properties inherit from your host, including across the embedded
player's shadow DOM:

| Property | Default |
| --- | --- |
| `--ieee1599-highlight-color` | `rgba(255, 180, 0, 0.4)` |
| `--ieee1599-cursor-color` | `#b45309` |
| `--ieee1599-cursor-width` | `2` |
| `--ieee1599-focus-color` | `#2563eb` |
| `--ieee1599-score-height` | `70vh` |
| `--ieee1599-text-color` | inherited |
| `--ieee1599-background` | `transparent` |

Interaction tests cover keyboard access, focus, zoom, labels and alerts. This
is not a complete WCAG conformance or screen-reader certification.

## Comparing notations

Each `graphic_instance_group` is an alternative notation, such as a full score,
instrument part, or edition. Pages within a group are not separate notations.
The [starter player](../examples/starter/index.html) and embedded player open
one score by default. Select **Compare a second score** to add an independently
selectable score beside it. Narrow windows stack the panes. Page navigation
and zoom are independent; both panes highlight the same musical events, and
clicking either score seeks the single shared recording. A missing event in
one notation does not prevent the other from following.

Applications needing more than two panes can use `createScoreWorkspace()`
from the existing score-pager module. There is no fixed pane limit; image and
DOM memory still depend on the material and browser.

```js
import { createScoreWorkspace } from 'ieee1599jslibrary/ui/score-pager.js';

const scores = createScoreWorkspace({
  container: document.querySelector('#scores'),
  scores: projection.graphicInstances,
  onSeek: (ref) => player.seek(timeline.resolve(ref).time),
  onError: (error) => { errorOutput.textContent = error.message; }
});
const comparison = scores.addScore(1); // Index among nonempty groups.
scores.addScore(0); // A third independently navigable pane.
scores.highlight(timeline.eventsAt(player.currentTime), {
  follow: player.state === 'playing'
});
scores.removeScore(comparison);
// When closing the document:
scores.dispose();
```

`addScore()` without an index cycles through nonempty groups. A document with
one group can display that group in several panes for independent browsing.
Notation selection preserves focus on the selector and follows the last
highlighted event. Removing a focused pane moves focus to a surviving selector;
hosts with a comparison toggle can return focus to that toggle before removal.
Disposal removes all panes and cancels their pending image metadata requests.
With `onError`, unavailable pages are reported and skipped during following;
other panes and playback remain usable. A pager's `ready` still rejects for
the failed page. `resolvePage(page)` optionally resolves local image URLs
lazily, without fetching or uploading local files.

## IEEE 1599 images from an IIIF server

No schema extension is required. Put the **IIIF Image API 2 or 3 `info.json`
URL** in the existing notational `graphic_instance/@file_name`:

```xml
<graphic_instance_group description="Digitized score">
  <graphic_instance position_in_group="1"
      file_format="image_jpeg" encoding_format="image_jpeg" measurement_unit="pixels"
      file_name="https://images.example.org/iiif/score-page-1/info.json">
    <graphic_event event_ref="e1"
        upper_left_x="100" upper_left_y="200"
        lower_right_x="180" lower_right_y="300"/>
  </graphic_instance>
</graphic_instance_group>
```

Place this group inside `<notational>` and define `e1` in the Spine.
`createPlayerProjection()` already resolves that URL relative to the XML.
`createScoreView()`, the pager and the embedded player detect `info.json`,
fetch the metadata and request the full region. They prefer the largest
advertised size within the service's limits without upscaling. If no sizes
are advertised, API 3 uses `max`, which the server caps. API 2 uses `full`
only if it fits the limits; otherwise it requests a bounded width if the
profile supports width-based scaling. If no such API 2 size is available,
the score view reports an error instead of requesting the original anyway.
With `info.json`, express rectangles in **the original full image's pixels**
(`width`/`height` in the metadata), even when the response is smaller.

To display a particular crop or rotation, use the **complete image request
URL** in `file_name`, not `info.json`. For example:

```text
https://images.example.org/iiif/score-page-1/100,50,400,200/160,/90/default.jpg
```

This requests a 400 by 200 pixel region at `(100, 50)`, scales it to 160
pixels wide and rotates it 90 degrees clockwise on the server. The score view
loads that URL as written without fetching metadata or an uncropped image.
For a direct request, express rectangles in **the returned image's pixels**
after cropping, scaling and rotation. The server decides whether the requested
combination is supported; an image failure does not trigger a full-image retry.

To resolve a service base URL programmatically, use the adapter. It also
accepts a complete image request URL: in that case it fetches sibling
`info.json` for the metadata and returns the explicit URL unchanged.

```js
import { loadIIIFImage } from 'ieee1599jslibrary/adapters/iiif';
const image = await loadIIIFImage('https://images.example.org/iiif/score-page-1');
// image: { url, width, height, version }; width and height are always
// the full source dimensions, not the returned representation's size.
```

No IIIF Presentation manifests, annotation lists, tiled deep-zoom viewer,
MEI/MusicXML adapter or authentication flow is included. Metadata resolution
requires CORS and generates default JPEG requests. Unsupported versions,
failed requests and malformed metadata are surfaced.
The client does not crop, rotate, resize, convert, encode or store derivatives.
IIIF servers can generate representations internally: confirm that your
institution permits the requested representation and access. An IIIF service
does not grant new media rights. Authentication queries on `info.json` are not
silently forwarded to another advertised image service.

See the [Image API 2.1](https://iiif.io/api/image/2.1/) and
[Image API 3.0](https://iiif.io/api/image/3.0/) specifications.

## An embeddable player

For a plain page, use the source modules (served over HTTP), without a bundler:

```html
<ieee1599-player src="./materials/piece.xml"></ieee1599-player>
<script type="module">
  import { defineIEEE1599Player } from './src/ui/player-element.js';
  defineIEEE1599Player();
</script>
```

For a package consumer, import
`ieee1599jslibrary/ui/player-element.js` and call `defineIEEE1599Player()`.
Registration is explicit and must happen once per custom-element name and
registry; simply importing a module registers nothing and creates no context.
The function returns a typed constructor for programmatic use.

Try the [embedding example](../examples/embed/index.html). It offers notation
selection, including IIIF pages, an optional second score, and indexed audio
recordings. Scores are usable without audio. XML is loaded leniently by
default with visible validation findings; add the boolean `strict` attribute
to require DTD-valid documents. No source XML or metadata is inserted as HTML.

Audio uses the buffered player and is loaded only when the user presses Play
or calls `play()`; long recordings requiring streaming use the explicit
[streaming API](streaming.md), not an implicit backend switch. Video playback
is not part of this first embedding component.

The element exposes `src`, `load(url?)`, `play()`, `pause()`, `seek(seconds)`,
`dispose()`, `state`, `currentTime` and `duration`. `seek()` requires a loaded
recording and otherwise throws explicitly. Before audio has loaded,
score clicks remember a score event for the initial play. Recording changes
keep that score event but do not autoplay. `load` events contain
`{document, projection}`; transport events retain their usual detail.
All bubble and cross shadow boundaries. Failures are also shown inside the
component. Disconnecting aborts loading, disposes views and closes the owned
audio context; reconnecting reloads `src`. Concurrent components are isolated.

Style through inherited CSS variables or shadow parts `title`, `authors`,
`controls`, `status`, `error`, `compare` and `score`. The controls use native buttons,
selects and ranges. There are no external scripts, fonts or runtime packages.
