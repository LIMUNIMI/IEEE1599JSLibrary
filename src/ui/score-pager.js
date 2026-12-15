/**
 * Accessible multi-page score navigation, zoom and score following.
 * @module ieee1599/ui/score-pager
 */
import { createScoreView } from './score-view.js';

/**
 * Show score pages using full-image pixel coordinates. Zoom scrolls within a
 * labelled viewport; highlighting can follow pages without moving keyboard
 * focus. Automatic scrolling is opt-in.
 * @param {object} options
 * @param {HTMLElement} options.container Host element.
 * @param {readonly import('./score-view.js').ScorePage[]} options.pages Ordered score pages.
 * @param {(eventRef: string) => void} options.onSeek Called on score activation.
 * @param {string} [options.label] Accessible pane name.
 * @param {(page: import('./score-view.js').ScorePage) => import('./score-view.js').ScorePage} [options.resolvePage]
 *   Resolve an image lazily, for example from a selected local folder.
 * @param {(error: unknown) => void} [options.onError] Report unavailable pages; following skips them.
 * @returns {{readonly pageIndex: number, readonly zoom: number, readonly ready: Promise<void>,
 *   showPage: (index: number) => void, setZoom: (zoom: number) => void,
 *   highlight: (refs: readonly string[], options?: {follow?: boolean, scroll?: boolean}) => void,
 *   dispose: () => void}}
 */
export function createScorePager({ container, pages, onSeek, label: paneLabel = 'Score', resolvePage = (page) => page, onError }) {
  if (!pages.length) throw new Error('At least one score page is required');
  const root = document.createElement('div');
  root.className = 'ieee1599-score-pager';
  const toolbar = document.createElement('div');
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', `${paneLabel} navigation`);
  toolbar.style.cssText = 'display:flex;flex-wrap:wrap;gap:.5rem;align-items:center';
  const previous = document.createElement('button');
  previous.type = 'button'; previous.textContent = 'Previous page';
  const next = document.createElement('button');
  next.type = 'button'; next.textContent = 'Next page';
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  const label = document.createElement('label');
  label.textContent = 'Zoom ';
  const zoomInput = document.createElement('input');
  zoomInput.type = 'range'; zoomInput.min = '0.5'; zoomInput.max = '4'; zoomInput.step = '0.25'; zoomInput.value = '1';
  label.append(zoomInput);
  const viewport = document.createElement('div');
  viewport.tabIndex = 0;
  viewport.setAttribute('role', 'region');
  viewport.setAttribute('aria-label', `${paneLabel} pages`);
  viewport.style.overflow = 'auto';
  viewport.style.maxHeight = 'var(--ieee1599-score-height, 70vh)';
  toolbar.append(previous, status, next, label);
  root.append(toolbar, viewport);
  container.append(root);
  let pageIndex = 0;
  let zoom = 1;
  let refs = /** @type {readonly string[]} */ ([]);
  const unavailable = new Set();
  /** @type {ReturnType<typeof createScoreView> | null} */
  let view = null;
  /** @type {Promise<void>} */
  let ready = Promise.resolve();
  let disposed = false;
  function loadPage() {
    view?.dispose();
    view = null;
    try {
      view = createScoreView({ container: viewport, page: resolvePage(pages[pageIndex]), onSeek });
      ready = view.ready;
    } catch (error) {
      ready = Promise.reject(error);
    }
    const request = ready;
    const index = pageIndex;
    ready.catch((error) => {
      if (disposed || ready !== request) return;
      unavailable.add(index);
      if (!onError) {
        // ScoreView displays asynchronous image errors; resolvers can fail before it exists.
        if (!view) {
          const alert = document.createElement('p');
          alert.setAttribute('role', 'alert');
          alert.textContent = error instanceof Error ? error.message : String(error);
          viewport.replaceChildren(alert);
        }
        return;
      }
      onError(error);
      const fallback = pages.findIndex((_, i) => !unavailable.has(i) && i > index);
      let previous = index - 1;
      while (previous >= 0 && unavailable.has(previous)) previous--;
      if (fallback >= 0 || previous >= 0) showPage(fallback >= 0 ? fallback : previous);
    });
  }
  function update() {
    previous.disabled = pageIndex === 0;
    next.disabled = pageIndex === pages.length - 1;
    status.textContent = `Page ${pageIndex + 1} of ${pages.length}`;
    view?.setZoom(zoom);
    view?.highlight(refs);
  }
  /** @param {number} index */
  function showPage(index) {
    if (disposed) throw new Error('Score pager is disposed');
    if (!Number.isInteger(index) || index < 0 || index >= pages.length) throw new RangeError('Invalid score page');
    if (pageIndex === index) return;
    const focused = root.getRootNode();
    const active = 'activeElement' in focused ? focused.activeElement : null;
    const removedFocus = active instanceof Element && viewport.contains(active) && active !== viewport;
    pageIndex = index;
    viewport.replaceChildren();
    loadPage();
    viewport.scrollTop = 0;
    viewport.scrollLeft = 0;
    update();
    if (removedFocus || (active === previous && previous.disabled) || (active === next && next.disabled)) viewport.focus();
  }
  /** @param {number} value */
  function setZoom(value) {
    if (disposed) throw new Error('Score pager is disposed');
    if (!Number.isFinite(value) || value < 0.5 || value > 4) throw new RangeError('Zoom must be between 0.5 and 4');
    zoom = value;
    zoomInput.value = String(zoom);
    view?.setZoom(zoom);
  }
  const onPrevious = () => showPage(pageIndex - 1);
  const onNext = () => showPage(pageIndex + 1);
  const onZoom = () => setZoom(Number(zoomInput.value));
  /** @param {KeyboardEvent} event */
  const onKey = (event) => {
    if (event.target !== viewport) return;
    const index = event.key === 'PageDown' ? Math.min(pages.length - 1, pageIndex + 1)
      : event.key === 'PageUp' ? Math.max(0, pageIndex - 1) : -1;
    if (index >= 0) { event.preventDefault(); showPage(index); }
  };
  previous.addEventListener('click', onPrevious);
  next.addEventListener('click', onNext);
  zoomInput.addEventListener('input', onZoom);
  viewport.addEventListener('keydown', onKey);
  loadPage();
  update();
  return {
    get pageIndex() { return pageIndex; },
    get zoom() { return zoom; },
    get ready() { return ready; },
    showPage, setZoom,
    highlight(eventRefs, { follow = true, scroll = false } = {}) {
      if (disposed) return;
      const changed = refs.length !== eventRefs.length || refs.some((ref, index) => ref !== eventRefs[index]);
      if (changed) refs = [...eventRefs];
      const previousPage = pageIndex;
      const focused = viewport.getRootNode() instanceof ShadowRoot
        ? /** @type {ShadowRoot} */ (viewport.getRootNode()).activeElement : document.activeElement;
      const editingEvent = focused instanceof Element && focused.getAttribute('role') === 'button'
        && viewport.contains(focused) && focused.matches(':focus-visible');
      if (follow && !editingEvent && !pages[pageIndex].events.some((event) => refs.includes(event.eventRef))) {
        const index = pages.findIndex((page, i) => !unavailable.has(i) && page.events.some((event) => refs.includes(event.eventRef)));
        if (index >= 0) showPage(index);
      }
      view?.highlight(refs);
      if (scroll && (changed || previousPage !== pageIndex)) view?.scrollToCurrent();
    },
    dispose() {
      disposed = true;
      view?.dispose();
      previous.removeEventListener('click', onPrevious);
      next.removeEventListener('click', onNext);
      zoomInput.removeEventListener('input', onZoom);
      viewport.removeEventListener('keydown', onKey);
      root.remove();
    }
  };
}

/**
 * Independently selectable notations sharing score-event highlighting and seeking.
 * Starts with one pane. Hosts can add any number of panes; this API imposes no
 * fixed limit. Each pane owns its page, zoom, focus and image-loading lifecycle.
 * @param {object} options
 * @param {HTMLElement} options.container Host for responsive comparison panes.
 * @param {readonly {description?: string | null, pages: readonly import('./score-view.js').ScorePage[]}[]} options.scores
 *   Graphic instance groups; empty groups are omitted.
 * @param {(eventRef: string) => void} options.onSeek Shared score activation callback.
 * @param {(error: unknown) => void} [options.onError] Image/loading failure reporter.
 * @param {(page: import('./score-view.js').ScorePage) => import('./score-view.js').ScorePage} [options.resolvePage]
 *   Optional lazy image URL resolver.
 * @returns {{addScore: (scoreIndex?: number) => HTMLElement, removeScore: (pane: HTMLElement) => void,
 *   highlight: (refs: readonly string[], options?: {follow?: boolean, scroll?: boolean}) => void,
 *   readonly count: number, dispose: () => void}}
 */
export function createScoreWorkspace({ container, scores, onSeek, onError, resolvePage }) {
  const available = scores.filter((score) => score.pages.length);
  if (!available.length) throw new Error('At least one score with pages is required');
  const root = document.createElement('div');
  root.className = 'ieee1599-score-workspace';
  root.tabIndex = -1;
  root.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,24rem),1fr));gap:1rem;min-width:0';
  container.append(root);
  /** @type {Map<HTMLElement, {pager: ReturnType<typeof createScorePager>, select: HTMLSelectElement}>} */
  const panes = new Map();
  /** @type {readonly string[]} */
  let refs = [];
  let serial = 0;
  let disposed = false;
  /** @param {number} [scoreIndex] */
  function addScore(scoreIndex = panes.size % available.length) {
    if (disposed) throw new Error('Score workspace is disposed');
    if (!Number.isInteger(scoreIndex) || !available[scoreIndex]) throw new RangeError('Invalid score index');
    const pane = document.createElement('section');
    pane.style.minWidth = '0';
    const name = `Score ${++serial}`;
    pane.setAttribute('aria-label', name);
    const heading = document.createElement('h2');
    heading.textContent = name;
    const label = document.createElement('label');
    label.textContent = `${name} notation `;
    const select = document.createElement('select');
    select.style.maxWidth = '100%';
    available.forEach((score, i) => select.add(new Option(score.description || `Notation ${i + 1}`, String(i))));
    select.value = String(scoreIndex);
    label.append(select);
    const host = document.createElement('div');
    pane.append(heading, label, host);
    root.append(pane);
    const makePager = () => {
      const pager = createScorePager({ container: host, pages: available[Number(select.value)].pages,
        onSeek, onError, resolvePage, label: name });
      pager.highlight(refs);
      return pager;
    };
    const entry = { pager: makePager(), select };
    select.addEventListener('change', () => {
      entry.pager.dispose();
      entry.pager = makePager();
    });
    panes.set(pane, entry);
    return pane;
  }
  addScore();
  return {
    addScore,
    removeScore(pane) {
      const entry = panes.get(pane);
      if (!entry) throw new Error('Unknown score pane');
      const tree = root.getRootNode();
      const active = 'activeElement' in tree ? tree.activeElement : null;
      const removedFocus = active instanceof Element && pane.contains(active);
      entry.pager.dispose();
      pane.remove();
      panes.delete(pane);
      if (removedFocus) (panes.values().next().value?.select ?? root).focus();
    },
    highlight(eventRefs, options) {
      refs = [...eventRefs];
      for (const { pager } of panes.values()) pager.highlight(refs, options);
    },
    get count() { return panes.size; },
    dispose() {
      disposed = true;
      for (const { pager } of panes.values()) pager.dispose();
      panes.clear();
      root.remove();
    }
  };
}
