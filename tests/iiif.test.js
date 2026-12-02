import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadIIIFImage } from '../src/adapters/iiif.js';

test('IIIF reports HTTP, metadata and unsupported source failures without guessing a manifest', async (t) => {
  const info = { '@context': 'http://iiif.io/api/image/3/context.json', id: 'https://images.test/score', width: 100, height: 200 };
  let response = { ok: false, status: 403, json: async () => info };
  t.mock.method(globalThis, 'fetch', async () => response);
  await assert.rejects(loadIIIFImage('https://images.test/score'), /HTTP 403/);
  for (const invalid of [{ type: 'Manifest' }, { ...info, width: 0 }, { ...info, id: null }, { ...info, id: 'javascript:alert(1)' }]) {
    response = { ok: true, json: async () => invalid };
    await assert.rejects(loadIIIFImage('https://images.test/score/info.json'));
  }
  await assert.rejects(loadIIIFImage('file:///score/info.json'), /HTTP/);
});

test('IIIF retains escaped identifiers and explicit queries, and forwards abort signals', async (t) => {
  const abort = new AbortController();
  let requested;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requested = url.href;
    assert.equal(options.signal, abort.signal);
    options.signal.throwIfAborted();
    return { ok: true, url: url.href, json: async () => ({
      '@context': ['http://iiif.io/api/image/2/context.json'],
      '@id': 'https://images.test/score%2Fpage?access=public', width: 600, height: 900
    }) };
  });
  const result = await loadIIIFImage('https://images.test/score%2Fpage?metadata=public', { signal: abort.signal });
  assert.equal(requested, 'https://images.test/score%2Fpage/info.json?metadata=public');
  assert.equal(result.url, 'https://images.test/score%2Fpage/full/full/0/default.jpg?access=public');
  abort.abort();
  await assert.rejects(loadIIIFImage('https://images.test/score', { signal: abort.signal }), { name: 'AbortError' });
});

test('IIIF selects advertised full-region sizes using the syntax for each API version', async (t) => {
  const service = 'https://images.test/score';
  for (const version of [2, 3]) {
    const info = {
      '@context': `http://iiif.io/api/image/${version}/context.json`,
      [version === 3 ? 'id' : '@id']: service, width: 1200, height: 600,
      profile: version === 3 ? 'level0' : ['http://iiif.io/api/image/2/level0.json'],
      sizes: [{ width: 300, height: 150 }, { width: 200, height: 100 }]
    };
    const fetch = t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => info }));
    assert.deepEqual(await loadIIIFImage(`${service}/info.json`), {
      url: `${service}/full/${version === 3 ? '300,150' : '300,'}/0/default.jpg`,
      width: 1200, height: 600, version
    });
    fetch.mock.restore();
  }
});

test('IIIF uses API 3 max or a safe API 2 width when the server limits full images', async (t) => {
  const service = 'https://images.test/score';
  let info;
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => info }));
  info = { '@context': 'http://iiif.io/api/image/3/context.json', id: service,
    width: 1000, height: 2000, profile: 'level1', maxWidth: 500, maxArea: 90000 };
  assert.equal((await loadIIIFImage(service)).url, `${service}/full/max/0/default.jpg`);

  const limits = { maxWidth: 500 };
  info = { '@context': 'http://iiif.io/api/image/2/context.json', '@id': service,
    width: 1000, height: 2000, profile: ['http://iiif.io/api/image/2/level1.json', limits] };
  // With no separate maxHeight, the portrait page is limited to 250x500.
  assert.equal((await loadIIIFImage(service)).url, `${service}/full/250,/0/default.jpg`);
  limits.maxArea = 90000;
  assert.equal((await loadIIIFImage(service)).url, `${service}/full/212,/0/default.jpg`);
  info.profile[0] = 'http://iiif.io/api/image/2/level0.json';
  await assert.rejects(loadIIIFImage(service), /without advertising a usable size/);
  limits.supports = ['sizeByW'];
  assert.equal((await loadIIIFImage(service)).url, `${service}/full/212,/0/default.jpg`);
});

test('IIIF keeps explicit crop, size, mirror, rotation, quality, format and query unchanged', async (t) => {
  const service = 'https://images.test/score%2Fpage';
  const requested = `${service}/pct%3A10,20,40,50/160,/%2190/gray.png?view=published`;
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true, json: async () => ({
      '@context': 'http://iiif.io/api/image/3/context.json', id: 'https://canonical.test/score',
      width: 1200, height: 600, sizes: [{ width: 300, height: 150 }]
    })
  }));
  assert.deepEqual(await loadIIIFImage(requested), { url: requested, width: 1200, height: 600, version: 3 });
  assert.deepEqual(fetch.mock.calls.map(({ arguments: [url] }) => url.href), [`${service}/info.json?view=published`]);
});
