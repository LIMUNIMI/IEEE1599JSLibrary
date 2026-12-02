import { createBufferedAudioPlayer, createSynchronizedMediaPlayer, createPlayerProjection, parseIEEE1599Document } from '../../src/index.js';
import { scoreCanvas } from '../shared/score.js';
import { createAssetSource } from './assets.js';
import { instrumentCatalogue, recordingTimeline } from './model.js';
import { mountListeningPanels } from './panels.js';
import { preloadInstrumentAngles } from './preload.js';
import { createVideoFeedManager } from './video-feeds.js';

/** @template {HTMLElement} T @param {string} id @param {{new(): T}} type */
function element(id, type) {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`Missing DmITE control: ${id}`);
  return found;
}

const files = element('assets', HTMLInputElement);
const served = element('served', HTMLButtonElement);
const status = element('status', HTMLElement);
const error = element('error', HTMLElement);
const validation = element('validation', HTMLElement);
const title = element('title', HTMLElement);
const credits = element('credits', HTMLElement);
const edition = element('edition', HTMLSelectElement);
const pages = element('page', HTMLSelectElement);
const events = element('event', HTMLSelectElement);
const jump = element('jump', HTMLButtonElement);
const canvas = element('score', HTMLCanvasElement);
const note = element('note', HTMLOutputElement);
const panels = element('panels', HTMLElement);
const play = element('play', HTMLButtonElement);
const rewind = element('rewind', HTMLButtonElement);
const slow = element('slow', HTMLButtonElement);
const normal = element('normal', HTMLButtonElement);
const fast = element('fast', HTMLButtonElement);
const oneNote = element('one-note', HTMLInputElement);
const position = element('position', HTMLInputElement);
const time = element('time', HTMLOutputElement);
const help = element('help', HTMLButtonElement);
const about = element('about', HTMLDialogElement);
const transport = [play, rewind, slow, normal, fast, oneNote, position, jump];

/** @param {boolean} playing */
function showPlaying(playing) {
  play.textContent = playing ? 'Pause' : 'Play';
  play.dataset.state = playing ? 'playing' : 'paused';
}

/** @param {number} seconds @param {number} duration */
function showPosition(seconds, duration) {
  position.max = String(duration);
  position.value = String(seconds);
  position.style.setProperty('--progress', `${duration > 0 ? seconds / duration * 100 : 0}%`);
}

/** @type {{controller: AbortController, dispose?: () => void} | undefined} */
let session;

/** @param {unknown} reason */
function report(reason) {
  error.textContent = reason instanceof Error ? reason.message : String(reason);
}

/** @param {HTMLSelectElement} select @param {{label: string, value: string}[]} options */
function choices(select, options) {
  select.replaceChildren(...options.map(({ label, value }) => new Option(label, value)));
}

/** @param {string[]} labels */
const indexed = (labels) => labels.map((label, i) => ({ label, value: String(i) }));

/**
 * Set up one score, three independent listening choices and one audible
 * fully decoded recording. No presentation timer is a playback clock.
 * @param {ReturnType<typeof createAssetSource>} source
 * @param {import('../../src/model/document.js').IEEE1599Document} doc
 * @param {string} params
 * @param {AbortSignal} signal
 */
function mount(source, doc, params, signal) {
  const { metadata, spine, graphicInstances, audioTracks, logicalEvents } = createPlayerProjection(doc);
  const editions = graphicInstances.filter((group) => group.pages.length);
  if (!editions.length) throw new Error('The IEEE 1599 document has no score images');
  const instruments = instrumentCatalogue(params, source.documentURL, audioTracks);
  const spineIds = spine.map(({ id }) => id);
  /** @type {Map<string, string[]>} */
  const notes = new Map();
  for (const { eventRef, kind, pitches } of logicalEvents) {
    const labels = kind === 'rest' ? ['rest'] : pitches.map(({ step, octave, accidental }) =>
      `${step}${accidental === 'sharp' ? '#' : accidental === 'flat' ? 'b' : ''}${octave}`);
    notes.set(eventRef, [...(notes.get(eventRef) ?? []), ...labels]);
  }

  title.textContent = metadata.mainTitle || 'DmITE';
  const people = metadata.authors.filter(({ type }) => type === 'composer');
  credits.textContent = [metadata.workTitle, (people.length ? people : metadata.authors).map(({ name }) => name).join(', ')]
    .filter(Boolean).join(' · ');
  validation.textContent = `${doc.issues.length} XML validation finding(s)`;
  choices(edition, indexed(editions.map((group, i) => group.description || `Score ${i + 1}`)));
  choices(events, spineIds.map((id) => ({ label: id, value: id })));
  for (const control of [edition, pages, events]) control.disabled = false;

  /** @type {{url: string, player: ReturnType<typeof createBufferedAudioPlayer>,
   *   transport: ReturnType<typeof createSynchronizedMediaPlayer>,
   *   tracks: Set<string>,
   *   timeline: ReturnType<typeof recordingTimeline>} | undefined} */
  let active;
  /** @type {AbortController | undefined} */
  let pending;
  /** @type {AudioContext | undefined} */
  let context;
  let resume = false;
  let resumeRef = '';
  let resumeOccurrence = 0;
  let rate = 100;
  /** @type {number | undefined} */
  let noteEnd;
  let lastRefs = '';
  let lastState = '';
  let shown = 0;
  let frame = 0;
  const listeners = { signal };
  const view = scoreCanvas(canvas, seekEvent, 'rgba(228, 21, 28, 0.45)');
  const pageList = () => editions[Number(edition.value)].pages;
  const videoFeedManager = createVideoFeedManager({
    source,
    instruments,
    spineIds,
    getActive: () => active,
    videoPosition,
    onRenderError(reason) {
      status.textContent = 'Video synchronization interrupted.';
      report(reason);
    }
  });

  async function showPage() {
    const request = ++shown;
    const page = pageList()[Number(pages.value)];
    canvas.hidden = true;
    try {
      await source.use(page.url, (url) => view.show({ ...page, url }));
      if (!signal.aborted && shown === request) canvas.hidden = false;
    } catch (reason) {
      if (!signal.aborted && shown === request) report(reason);
    }
  }

  function showEdition() {
    choices(pages, indexed(pageList().map(({ position }) => String(position))));
    lastRefs = '';
    void showPage();
  }

  /** @param {boolean} ready */
  function enableTransport(ready) {
    for (const control of transport) control.disabled = !ready;
    slow.disabled ||= rate <= 50;
    fast.disabled ||= rate >= 100;
  }

  /** @param {number} next */
  function changeRate(next) {
    rate = Math.max(50, Math.min(next, 100));
    normal.textContent = `${rate}%`;
    active?.player.setRate(rate / 100);
    enableTransport(Boolean(active));
  }

  /** @param {number} seconds */
  async function seek(seconds) {
    if (!active) return;
    const recording = active;
    const { player, transport, timeline } = recording;
    try {
      await transport.seek(seconds);
      if (active !== recording) return;
      if (oneNote.checked && transport.state === 'playing') {
        noteEnd = timeline.nextBoundary(player.currentTime, player.duration);
      }
      refresh();
    } catch (reason) {
      if (active === recording) report(reason);
    }
  }

  /** @param {string} ref */
  function seekEvent(ref) {
    if (!active) {
      status.textContent = 'Wait for a recording to load before seeking.';
      return;
    }
    void seek(active.timeline.resolve(ref).time);
  }

  /** @param {NonNullable<typeof active>} recording */
  async function start(recording) {
    const { player, transport, timeline } = recording;
    if (transport.state === 'ended') player.seek(0);
    if (oneNote.checked && player.currentTime < timeline.firstTime && timeline.firstTime < player.duration) {
      player.seek(timeline.firstTime);
    }
    noteEnd = oneNote.checked ? timeline.nextBoundary(player.currentTime, player.duration) : undefined;
    try {
      await transport.play();
    } catch (reason) {
      if (active === recording) report(reason);
    }
  }

  /** @param {import('./model.js').Angle} angle */
  async function selectRecording({ track }) {
    if (active?.url === track.url) {
      pending?.abort();
      enableTransport(true);
      status.textContent = 'Recording ready';
      return;
    }
    if (active?.tracks.has(track.url)) {
      pending?.abort();
      active.player.setGain(active.url, 0);
      active.player.setGain(track.url, 1);
      active.url = track.url;
      active.timeline = recordingTimeline(spineIds, track);
      noteEnd = oneNote.checked && active.player.state === 'playing'
        ? active.timeline.nextBoundary(active.player.currentTime, active.player.duration) : undefined;
      lastRefs = '';
      refresh();
      return;
    }
    if (active) {
      resume = active.transport.state === 'playing' || active.transport.state === 'buffering';
      resumeRef = active.timeline.eventsAt(active.player.currentTime).at(-1) ?? '';
      resumeOccurrence = resumeRef ? active.timeline.occurrenceAt(resumeRef, active.player.currentTime) : 0;
    }
    pending?.abort();
    const request = new AbortController();
    pending = request;
    const old = active;
    noteEnd = undefined;
    enableTransport(Boolean(old));
    if (!old) showPlaying(false);
    error.textContent = '';
    status.textContent = 'Preloading instrument angles…';
    let player;
    /** @type {ReturnType<typeof createSynchronizedMediaPlayer> | undefined} */
    let transport;
    try {
      request.signal.throwIfAborted();
      context ??= new AudioContext();
      player = createBufferedAudioPlayer({ context });
      const loadingPlayer = player;
      const instrument = instruments.find((item) => item.angles.some((angle) => angle.track.url === track.url));
      if (!instrument) throw new Error('Recording has no instrument');
      const { tracks, failures } = await preloadInstrumentAngles({
        player: loadingPlayer, source, instrument, selectedURL: track.url, signal: request.signal
      });
      request.signal.throwIfAborted();
      if (failures.has(track.url)) throw failures.get(track.url);
      const timeline = recordingTimeline(spineIds, track);
      player.setRate(rate / 100);
      if (old && active === old) {
        resume = old.transport.state === 'playing' || old.transport.state === 'buffering';
        resumeRef = old.timeline.eventsAt(old.player.currentTime).at(-1) ?? '';
        resumeOccurrence = resumeRef ? old.timeline.occurrenceAt(resumeRef, old.player.currentTime) : 0;
      }
      if (resumeRef) player.seek(timeline.resolve(resumeRef, resumeOccurrence).time);
      player.addEventListener('error', (event) => {
        if (active?.player === loadingPlayer && event instanceof CustomEvent) report(event.detail.error);
      }, { signal: request.signal });
      transport = createSynchronizedMediaPlayer({
        audio: player,
        videos: videoFeedManager.synchronizedViews(loadingPlayer)
      });
      await old?.transport.dispose();
      request.signal.throwIfAborted();
      active = { url: track.url, player, transport, tracks, timeline };
      if (pending === request) pending = undefined;
      const shouldPlay = resume;
      resume = false;
      resumeRef = '';
      if (shouldPlay && player.state !== 'ended') await start(active);
      else await transport.seek(player.currentTime);
      request.signal.throwIfAborted();
      if (active?.player !== player || pending) return;
      enableTransport(true);
      status.textContent = 'Recording ready';
      if (failures.size) {
        report(new Error(`${failures.size} angle recording(s) unavailable: ${[...failures.values()]
          .map((reason) => reason instanceof Error ? reason.message : String(reason)).join('; ')}`));
      }
      refresh();
    } catch (reason) {
      if (active?.player === player) active = undefined;
      if (transport) await transport.dispose();
      else await player?.dispose();
      if (!request.signal.aborted) {
        enableTransport(Boolean(active));
        status.textContent = 'Recording unavailable. Select another angle or instrument, or reload assets.';
        const filename = decodeURIComponent(new URL(track.url).pathname.split('/').at(-1) ?? '');
        report(new Error(`${filename}: ${reason instanceof Error ? reason.message : String(reason)}`));
      }
    }
  }

  /**
   * Map the active recording clock from its most recent Spine event to one
   * instrument's indexed video timeline.
   * @param {ReturnType<typeof recordingTimeline>} videoTimeline
   * @param {number} seconds
   */
  function videoPosition(videoTimeline, seconds) {
    if (!active) return 0;
    const ref = active.timeline.eventsAt(seconds).at(-1);
    if (!ref) return 0;
    const occurrence = active.timeline.occurrenceAt(ref, seconds);
    const audioAnchor = active.timeline.resolve(ref, occurrence).time;
    const videoAnchor = videoTimeline.resolve(ref, occurrence).time;
    return Math.max(0, videoAnchor + seconds - audioAnchor);
  }

  function renderVideos() {
    const recording = active;
    if (!recording) return;
    videoFeedManager.render(recording);
  }

  function refresh() {
    if (!active) return;
    const { player, transport, timeline } = active;
    if (transport.state === 'playing' && noteEnd !== undefined && player.currentTime >= noteEnd) {
      transport.pause();
      void seek(noteEnd);
      noteEnd = undefined;
    }
    const seconds = player.currentTime;
    if (transport.state === 'buffering') status.textContent = 'Buffering video…';
    else if (lastState === 'buffering') status.textContent = 'Recording ready';
    lastState = transport.state;
    const playing = transport.state === 'playing' || transport.state === 'buffering';
    showPlaying(playing);
    showPosition(seconds, player.duration);
    time.value = `${seconds.toFixed(2)} / ${player.duration.toFixed(2)} s`;
    const refs = timeline.eventsAt(seconds);
    const key = refs.join(' ');
    if (key === lastRefs) return;
    lastRefs = key;
    view.highlight(refs);
    const page = pageList().findIndex((candidate) => candidate.events.some(({ eventRef }) => refs.includes(eventRef)));
    if (page >= 0 && page !== Number(pages.value)) {
      pages.value = String(page);
      void showPage();
    }
    note.value = refs.flatMap((ref) => notes.get(ref) ?? []).join(' ') || key;
  }

  function update() {
    if (active && (active.transport.state === 'playing' || active.transport.state !== lastState)) refresh();
    renderVideos();
    if (!signal.aborted) frame = requestAnimationFrame(update);
  }

  const listeningPanels = mountListeningPanels({
    container: panels,
    instruments,
    selectedIndex: 1,
    onRecordingChange: (angle) => { void selectRecording(angle); },
    onVideoChange: (feed, index) => videoFeedManager.change(feed, index),
    addVideo: (videoCanvas, videoStatus, index) => videoFeedManager.add(videoCanvas, videoStatus, index),
    signal
  });

  edition.addEventListener('change', showEdition, listeners);
  pages.addEventListener('change', () => void showPage(), listeners);
  jump.addEventListener('click', () => seekEvent(events.value), listeners);
  position.addEventListener('input', () => void seek(Number(position.value)), listeners);
  slow.addEventListener('click', () => changeRate(rate - 5), listeners);
  fast.addEventListener('click', () => changeRate(rate + 5), listeners);
  normal.addEventListener('click', () => changeRate(100), listeners);
  rewind.addEventListener('click', () => {
    active?.transport.pause();
    noteEnd = undefined;
    void seek(0);
    pages.value = '0';
    void showPage();
  }, listeners);
  play.addEventListener('click', () => {
    if (!active) return;
    if (active.transport.state === 'playing' || active.transport.state === 'buffering') active.transport.pause();
    else void start(active);
    refresh();
  }, listeners);
  oneNote.addEventListener('change', () => {
    active?.transport.pause();
    noteEnd = undefined;
    refresh();
  }, listeners);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && oneNote.checked) {
      active?.transport.pause();
      noteEnd = undefined;
      refresh();
    }
  }, listeners);
  changeRate(100);
  showEdition();
  void selectRecording(listeningPanels.recordingAt(1));
  update();

  return () => {
    pending?.abort();
    videoFeedManager.dispose();
    cancelAnimationFrame(frame);
    view.dispose();
    void (async () => {
      await active?.transport.dispose();
      await context?.close();
    })().catch(console.error);
  };
}

/** @param {Iterable<File>} [localFiles] */
async function load(localFiles) {
  session?.controller.abort();
  session?.dispose?.();
  const request = { controller: new AbortController(), dispose: /** @type {(() => void) | undefined} */ (undefined) };
  session = request;
  const { signal } = request.controller;
  status.textContent = 'Loading DmITE XML…';
  error.textContent = '';
  validation.textContent = '';
  title.textContent = 'DmITE';
  credits.textContent = '';
  canvas.hidden = true;
  note.value = '';
  time.value = '0.00 / 0.00 s';
  showPlaying(false);
  oneNote.checked = false;
  showPosition(0, 0);
  panels.replaceChildren();
  for (const control of [...transport, edition, pages, events]) control.disabled = true;
  try {
    const source = createAssetSource(localFiles);
    const [xml, params] = await Promise.all([
      source.text('variationsserieuses.xml', signal), source.text('params.xml', signal)
    ]);
    signal.throwIfAborted();
    const doc = parseIEEE1599Document(xml, { strict: false, baseURL: source.documentURL });
    request.dispose = mount(source, doc, params, signal);
  } catch (reason) {
    if (!signal.aborted) {
      status.textContent = 'Choose an assets folder to load the example.';
      report(reason);
      request.controller.abort();
    }
  }
}

files.addEventListener('change', () => {
  const selectedFiles = Array.from(files.files ?? []);
  files.value = '';
  if (selectedFiles.length) void load(selectedFiles);
});
served.addEventListener('click', () => void load());
help.addEventListener('click', () => about.showModal());
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return;
  session?.controller.abort();
  session?.dispose?.();
});
