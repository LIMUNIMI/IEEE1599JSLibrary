/**
 * Concurrently decode every indexed angle for one DmITE instrument.
 * @module examples/dmite/preload
 */

/**
 * Load angle buffers while preserving unavailable non-selected angles as
 * recoverable failures. A failure loading the selected track is returned to
 * the caller so it can reject the instrument switch.
 * @param {object} options
 * @param {ReturnType<import('../../src/media/buffered-audio.js').createBufferedAudioPlayer>} options.player
 * @param {ReturnType<import('./assets.js').createAssetSource>} options.source
 * @param {import('./model.js').Instrument} options.instrument
 * @param {string} options.selectedURL
 * @param {AbortSignal} options.signal
 * @returns {Promise<{tracks: Set<string>, failures: Map<string, unknown>}>}
 */
export async function preloadInstrumentAngles({ player, source, instrument, selectedURL, signal }) {
  const tracks = new Set();
  const failures = new Map();
  const queue = [...instrument.angles];
  await Promise.all([0, 1].map(async () => {
    while (queue.length) {
      const angle = queue.shift();
      if (!angle) break;
      try {
        const buffer = await source.use(angle.track.url,
          (url) => player.loadAudio(url, { signal }));
        signal.throwIfAborted();
        player.addAudio(buffer, { id: angle.track.url, gain: angle.track.url === selectedURL ? 1 : 0 });
        tracks.add(angle.track.url);
      } catch (reason) {
        signal.throwIfAborted();
        failures.set(angle.track.url, reason);
      }
    }
  }));
  signal.throwIfAborted();
  return { tracks, failures };
}
