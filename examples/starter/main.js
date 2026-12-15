/**
 * Starter web player for your own IEEE 1599 material: a score that follows a
 * recording, clickable score events, page turning and switching between
 * performances while keeping the score position. Copy this folder, change
 * what you need, and read the "Build your own player" guide for each step.
 * @module examples/starter
 */
import { createBufferedAudioPlayer, createPlayerProjection, createTimeline,
  loadIEEE1599Document } from '../../src/index.js';
import { createScoreWorkspace } from '../../src/ui/score-pager.js';
import { createTransportControls } from '../../src/ui/transport-controls.js';
import { createAssetSource } from '../dmite/assets.js';

/** @typedef {import('../../src/xml/parse.js').PlayerDocument} PlayerDocument */
/** @typedef {PlayerDocument['audioTracks'][number]} Recording */

/** @param {string} selector @returns {any} */
const element = (selector) => {
  const found = document.querySelector(selector);
  if (!found) throw new Error(`Missing page element: ${selector}`);
  return found;
};

/**
 * Recordings the player can use: tracks with a time for at least one score
 * event, excluding video (see the DmITE example for synchronized video).
 * @param {PlayerDocument} piece
 * @returns {Recording[]}
 */
export function playableRecordings(piece) {
  return piece.audioTracks.filter((track) => track.events.length > 0
    && !/^video/i.test(track.format ?? '') && !/\.(mp4|mov|m4v|avi)$/i.test(track.url));
}

/** Everything belonging to the document currently open. */
const session = {
  /** @type {AbortController | null} */ loading: null,
  /** @type {AbortController | null} */ recording: null,
  /** @type {ReturnType<typeof createBufferedAudioPlayer> | null} */ player: null,
  /** @type {{dispose(): void} | null} */ controls: null,
  /** @type {ReturnType<typeof createScoreWorkspace> | null} */ scores: null,
  /** @type {HTMLElement | null} */ comparison: null,
  /** @type {ReturnType<typeof createTimeline> | null} */ timeline: null,
  /** @type {ReturnType<typeof createAssetSource> | null} */ source: null,
  /** @type {string[]} */ spine: [],
  frame: 0
};

/**
 * Highlight the events sounding now and turn the page when they are elsewhere.
 * Animation frames only repaint; the player's clock is the time authority.
 */
function refresh() {
  cancelAnimationFrame(session.frame);
  session.frame = 0;
  const { player, timeline } = session;
  if (!player || !timeline) return;
  const current = timeline.eventsAt(player.currentTime);
  session.scores?.highlight(current, { follow: player.state === 'playing' });
  element('#now').textContent = `${current.join(', ') || '—'} at ${player.currentTime.toFixed(2)} s`;
  if (player.state === 'playing') session.frame = requestAnimationFrame(refresh);
}

/**
 * Load one recording. When switching, start at the score event the previous
 * recording was playing, so listeners can compare performances.
 * @param {Recording} recording
 * @param {AbortSignal} signal
 */
async function useRecording(recording, signal) {
  session.recording?.abort();
  const request = new AbortController();
  session.recording = request;
  signal = globalThis.AbortSignal.any([signal, request.signal]);
  const previous = session.player && session.timeline
    ? session.timeline.eventsAt(session.player.currentTime)[0] : undefined;
  const occurrence = previous && session.player && session.timeline
    ? session.timeline.occurrenceAt(previous, session.player.currentTime) : 0;
  session.controls?.dispose();
  const oldPlayer = session.player;
  session.player = null;
  await oldPlayer?.dispose();
  signal.throwIfAborted();
  element('#status').textContent = `Loading ${recording.url}…`;
  const player = createBufferedAudioPlayer();
  try {
    const buffer = session.source
      ? await session.source.use(recording.url, (url) => player.loadAudio(url, { signal }))
      : await player.loadAudio(recording.url, { signal });
    signal.throwIfAborted();
    player.addAudio(buffer, { id: 'recording' });
  } catch (error) {
    await player.dispose();
    if (error instanceof Error && error.name === 'AbortError') throw error;
    throw new Error(`Cannot play ${recording.url}: ${error instanceof Error ? error.message : error}`, { cause: error });
  }
  session.player = player;
  session.timeline = createTimeline(session.spine, recording.events);
  if (previous) player.seek(session.timeline.resolve(previous, occurrence).time);
  session.controls = createTransportControls({ container: element('#controls'), player });
  player.addEventListener('statechange', refresh);
  player.addEventListener('positionchange', refresh);
  player.addEventListener('error', (event) => report(/** @type {CustomEvent} */ (event).detail.error));
  element('#status').textContent = '';
  session.scores?.highlight(session.timeline.eventsAt(player.currentTime));
  refresh();
}

/** Release audio, listeners and the score view of the previous document. */
async function close() {
  const previous = { ...session };
  Object.assign(session, { loading: null, player: null, controls: null, scores: null, comparison: null, timeline: null,
    recording: null, source: null, spine: [], frame: 0 });
  element('#compare').checked = false;
  previous.loading?.abort();
  previous.recording?.abort();
  cancelAnimationFrame(previous.frame);
  previous.controls?.dispose();
  previous.scores?.dispose();
  previous.source?.dispose();
  await previous.player?.dispose();
}

let opening = 0;
/**
 * Open an IEEE 1599 document. Paths inside it (score images, recordings) are
 * resolved relative to the document, so keep them next to the XML.
 * @param {string} url
 * @param {ReturnType<typeof createAssetSource>} [source] Selected local folder.
 */
async function open(url, source) {
  const generation = ++opening;
  await close();
  if (generation !== opening) {
    source?.dispose();
    return;
  }
  const loading = new AbortController();
  session.loading = loading;
  session.source = source ?? null;
  element('#player').hidden = true;
  element('#status').textContent = `Opening ${url}…`;
  try {
    // Lenient mode keeps going on DTD findings; the projection still rejects
    // data the player cannot use. Use the inspector example to review findings.
    const doc = source
      ? await source.use(url, (localURL) => loadIEEE1599Document(localURL, {
        strict: false, baseURL: source.documentURL, signal: loading.signal
      }))
      : await loadIEEE1599Document(url, { strict: false, signal: loading.signal });
    loading.signal.throwIfAborted();
    const piece = createPlayerProjection(doc);
    const title = piece.metadata.mainTitle ?? piece.metadata.workTitle ?? 'Untitled';
    element('#title').textContent = title;
    document.title = title;
    element('#authors').textContent = piece.metadata.authors
      .map((author) => author.type ? `${author.name} (${author.type})` : author.name).join(', ');
    session.spine = piece.spine.map((event) => event.id);
    const scores = piece.graphicInstances.filter((group) => group.pages.length);
    const recordings = playableRecordings(piece);
    if (!scores.length) throw new Error('The document has no usable score pages (pixel coordinates required).');
    if (!recordings.length) throw new Error('The document has no indexed audio recording (audio layer, timing in seconds).');
    const select = element('#recording');
    select.replaceChildren(...recordings.map((recording, index) =>
      new Option(decodeURIComponent(recording.url.split('/').at(-1) ?? `Recording ${index + 1}`), String(index))));
    select.onchange = () => {
      useRecording(recordings[Number(select.value)], loading.signal).catch(report);
    };
    session.scores = createScoreWorkspace({
      container: element('#score'), scores, onError: report,
      resolvePage: (page) => session.source ? { ...page, url: session.source.imageURL(page.url) } : page,
      onSeek: (ref) => {
        if (session.player && session.timeline) session.player.seek(session.timeline.resolve(ref).time);
      }
    });
    element('#player').hidden = false;
    await useRecording(recordings[0], loading.signal);
    element('#status').textContent = [
      !doc.valid ? `Opened with ${doc.issues.length} validation finding(s); check them in the inspector example.` : '',
      ...piece.warnings.filter((warning) => !warning.startsWith('Unsupported XML element:'))
    ].filter(Boolean).join(' ');
  } catch (error) {
    report(error);
  }
}

/** @param {unknown} error */
function report(error) {
  if (error instanceof Error && error.name === 'AbortError') return;
  element('#status').textContent = error instanceof Error ? error.message : String(error);
}

element('#compare').addEventListener('change', () => {
  if (!session.scores) return;
  if (element('#compare').checked) {
    session.comparison = session.scores.addScore();
  } else if (session.comparison) {
    if (session.comparison.contains(document.activeElement)) element('#compare').focus();
    session.scores.removeScore(session.comparison);
    session.comparison = null;
  }
});
element('#open').addEventListener('submit', (/** @type {SubmitEvent} */ event) => {
  event.preventDefault();
  open(new URL(element('#document').value, location.href).href);
});
const requested = new URL(location.href).searchParams.get('document');
if (requested) element('#document').value = requested;
/** @type {File[]} Files held only while the user keeps this tab open. */
let selectedFiles = [];
element('#folder').addEventListener('change', () => {
  opening++;
  selectedFiles = [...element('#folder').files];
  const documents = selectedFiles.filter((file) => /\.xml$/i.test(file.name))
    .map((file) => file.webkitRelativePath.split('/').slice(1).join('/')).sort();
  element('#local-document').replaceChildren(...documents.map((name) => new Option(name, name)));
  element('#local-document').disabled = !documents.length;
  element('#open-local').disabled = !documents.length;
  close().then(() => {
    element('#player').hidden = true;
    element('#status').textContent = documents.length ? 'Select an IEEE 1599 XML file, then open it.' : 'No XML files found in the selected folder.';
  }).catch(report);
});
element('#open-local').addEventListener('click', () => {
  try {
    const source = createAssetSource(selectedFiles, {
      baseURL: new URL('./materials/', location.href).href,
      documentName: element('#local-document').value
    });
    open(source.documentURL, source).catch(report);
  } catch (error) {
    report(error);
  }
});
element('#clear').addEventListener('click', () => {
  opening++;
  selectedFiles = [];
  element('#folder').value = '';
  element('#local-document').replaceChildren();
  element('#local-document').disabled = true;
  element('#open-local').disabled = true;
  close().then(() => {
    element('#player').hidden = true;
    element('#title').textContent = document.title = 'IEEE 1599 starter player';
    element('#authors').textContent = '';
    element('#now').textContent = '';
    element('#recording').replaceChildren();
    element('#status').textContent = 'Materials cleared.';
  }).catch(report);
});
window.addEventListener('pagehide', () => { opening++; selectedFiles = []; close().catch(report); });
