/**
 * Own DmITE panel video loading, presentation and cancellation.
 * @module examples/dmite/video-feeds
 */
import { createVideoPresenter, openVideo } from '../shared/video.js';
import { recordingTimeline } from './model.js';

/** @typedef {{url: string, player: import('../../src/media/buffered-audio.js').BufferedAudioPlayer,
 *   transport: import('../../src/media/synchronized-player.js').SynchronizedMediaPlayer,
 *   tracks: Set<string>, timeline: ReturnType<typeof recordingTimeline>}} ActiveRecording */

/** @typedef {{canvas: HTMLCanvasElement, status: HTMLElement, controller?: AbortController,
 *   presenter?: ReturnType<typeof createVideoPresenter>, ready?: Promise<void>, offset?: number,
 *   timeline?: ReturnType<typeof recordingTimeline>}} VideoFeed */

/**
 * @param {object} options
 * @param {ReturnType<import('./assets.js').createAssetSource>} options.source
 * @param {import('./model.js').Instrument[]} options.instruments
 * @param {string[]} options.spineIds
 * @param {() => ActiveRecording | undefined} options.getActive
 * @param {(timeline: ReturnType<typeof recordingTimeline>, seconds: number) => number} options.videoPosition
 * @param {(error: unknown) => void} options.onRenderError
 */
export function createVideoFeedManager({
  source, instruments, spineIds, getActive, videoPosition, onRenderError
}) {
  /** @type {VideoFeed[]} */
  const feeds = [];
  let disposed = false;

  /** @param {VideoFeed} feed @param {number} index */
  async function load(feed, index) {
    feed.controller?.abort();
    feed.presenter?.dispose();
    feed.presenter = undefined;
    feed.timeline = undefined;
    feed.canvas.hidden = true;
    const controller = new AbortController();
    feed.controller = controller;
    const instrument = instruments[index];
    if (!instrument.video) {
      feed.status.textContent = 'No indexed video for this instrument.';
      feed.status.hidden = false;
      return;
    }

    feed.status.textContent = 'Opening video…';
    feed.status.hidden = false;
    /** @type {Awaited<ReturnType<typeof openVideo>> | undefined} */
    let picture;
    /** @type {ReturnType<typeof createVideoPresenter> | undefined} */
    let presenter;
    const cancelPrime = () => presenter?.dispose();
    try {
      picture = await source.media(instrument.video.path,
        (input) => openVideo(input, feed.canvas, controller.signal));
      if (controller.signal.aborted) {
        picture.dispose();
        return;
      }
      const timeline = recordingTimeline(spineIds, instrument.video.track);
      presenter = createVideoPresenter(picture, { seekOnGap: false });
      controller.signal.addEventListener('abort', cancelPrime, { once: true });
      const seconds = getActive()?.player.currentTime ?? 0;
      const position = videoPosition(timeline, seconds);
      feed.offset = position - seconds;
      await presenter.seek(position);
      if (controller.signal.aborted) return;
      feed.timeline = timeline;
      feed.presenter = presenter;
      feed.canvas.hidden = false;
      feed.status.hidden = true;
    } catch (reason) {
      if (presenter) presenter.dispose();
      else picture?.dispose();
      if (feed.controller === controller && !controller.signal.aborted) {
        feed.status.textContent = `Video unavailable: ${reason instanceof Error ? reason.message : String(reason)}`;
        feed.status.hidden = false;
        feed.canvas.hidden = true;
      }
    } finally {
      controller.signal.removeEventListener('abort', cancelPrime);
    }
  }

  /** @param {VideoFeed} feed @param {number} index */
  function change(feed, index) {
    if (disposed) return;
    const ready = load(feed, index).finally(() => {
      if (feed.ready === ready) feed.ready = undefined;
    });
    feed.ready = ready;
  }

  return {
    /** @param {HTMLCanvasElement} canvas @param {HTMLElement} status @param {number} index */
    add(canvas, status, index) {
      if (disposed) throw new Error('Video feed manager is disposed');
      const feed = { canvas, status };
      feeds.push(feed);
      change(feed, index);
      return feed;
    },
    /** @param {VideoFeed} feed @param {number} index */
    change,
    /** @param {ActiveRecording['player']} player */
    synchronizedViews(player) {
      return feeds.map((feed) => {
        /** @param {number} seconds */
        async function seek(seconds) {
          await feed.ready;
          if (getActive()?.player !== player || !feed.timeline) return;
          const position = videoPosition(feed.timeline, seconds);
          feed.offset = position - seconds;
          await feed.presenter?.seek(position);
        }
        /** @param {number} seconds */
        async function present(seconds) {
          if (getActive()?.player !== player || !feed.timeline || feed.ready) return;
          const presenter = feed.presenter;
          try {
            await presenter?.present(Math.max(0, seconds + (feed.offset ?? 0)));
          } catch (reason) {
            if (feed.presenter !== presenter) return;
            presenter?.dispose();
            feed.presenter = undefined;
            feed.timeline = undefined;
            feed.canvas.hidden = true;
            feed.status.textContent = `Video unavailable: ${reason instanceof Error ? reason.message : String(reason)}`;
            feed.status.hidden = false;
          }
        }
        return { seek, present };
      });
    },
    /** @param {ActiveRecording} recording */
    render(recording) {
      void recording.transport.present().catch((reason) => {
        if (getActive()?.player !== recording.player) return;
        recording.transport.pause();
        onRenderError(reason);
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const feed of feeds) {
        feed.controller?.abort();
        feed.presenter?.dispose();
      }
      feeds.length = 0;
    }
  };
}
