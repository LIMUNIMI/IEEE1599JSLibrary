import assert from 'node:assert/strict';
import { test } from 'node:test';
import { preloadInstrumentAngles } from '../examples/dmite/preload.js';

test('preloads angles concurrently, mutes alternatives and retains unavailable-angle failures', async () => {
  const urls = ['front.wav', 'left.wav', 'right.wav'];
  const added = [];
  let running = 0;
  let maximumRunning = 0;
  const player = {
    async loadAudio(url, { signal }) {
      running++;
      maximumRunning = Math.max(maximumRunning, running);
      await new Promise((resolve) => setTimeout(resolve, 2));
      running--;
      signal.throwIfAborted();
      if (url === 'left.wav') throw new Error('left unavailable');
      return { url };
    },
    addAudio(buffer, options) { added.push({ url: buffer.url, ...options }); }
  };
  const source = { use: (url, read) => read(url) };
  const instrument = { angles: urls.map((url) => ({ track: { url } })) };

  const result = await preloadInstrumentAngles({
    player, source, instrument, selectedURL: 'right.wav', signal: new AbortController().signal
  });

  assert.ok(maximumRunning > 1);
  assert.deepEqual([...result.tracks].sort(), ['front.wav', 'right.wav']);
  assert.match(result.failures.get('left.wav').message, /unavailable/);
  assert.deepEqual(added.sort((left, right) => left.url.localeCompare(right.url)), [
    { url: 'front.wav', id: 'front.wav', gain: 0 },
    { url: 'right.wav', id: 'right.wav', gain: 1 }
  ]);
});

test('does not turn a canceled angle load into an optional-angle failure', async () => {
  const controller = new AbortController();
  const promise = preloadInstrumentAngles({
    player: { async loadAudio() { controller.abort(); throw new Error('Canceled'); }, addAudio() {} },
    source: { use: (url, read) => read(url) },
    instrument: { angles: [{ track: { url: 'front.wav' } }] },
    selectedURL: 'front.wav',
    signal: controller.signal
  });
  await assert.rejects(promise, { name: 'AbortError' });
});
