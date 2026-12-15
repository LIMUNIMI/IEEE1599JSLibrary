import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startBrowserHarness } from './harness.js';

let harness;
before(async () => { harness = await startBrowserHarness(); });
after(async () => { await harness.close(); });

test('IIIF 2/3 requests use advertised sizes and preserve full-image score hit targets', async () => {
  const guide = await readFile(new URL('../../docs/score-ui.md', import.meta.url), 'utf8');
  const snippet = guide.match(/<graphic_instance_group\b[\s\S]+?<\/graphic_instance_group>/)?.[0];
  assert.ok(snippet, 'the guide includes a notational example');
  const page = await harness.browser.newPage();
  try {
    await page.route('**/iiif/**', (route) => {
      const url = new URL(route.request().url());
      const version = url.pathname.includes('/v2/') ? 2 : 3;
      const id = `${harness.base}iiif/v${version}/score%2Fpage`;
      if (url.pathname.endsWith('/info.json')) return route.fulfill({
        json: { '@context': `http://iiif.io/api/image/${version}/context.json`,
          [version === 3 ? 'id' : '@id']: id, width: 1000, height: 500, sizes: [{ width: 200, height: 100 }],
          profile: version === 3 ? 'level0' : ['http://iiif.io/api/image/2/level0.json'] }
      });
      if (url.href !== `${id}/full/${version === 3 ? '200,100' : '200,'}/0/default.jpg`) {
        return route.fulfill({ status: 400 });
      }
      return route.fulfill({ contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="white"/></svg>' });
    });
    await page.goto(harness.base);
    for (const version of [2, 3]) {
      const result = await page.evaluate(async ({ base, version, snippet }) => {
        const { createScoreView } = await import('/src/ui/score-view.js');
        const { createPlayerProjection, parseIEEE1599Document } = await import('/src/index.js');
        const group = snippet.replace('https://images.example.org/iiif/score-page-1/info.json',
          `iiif/v${version}/score%2Fpage/info.json`);
        const projection = createPlayerProjection(parseIEEE1599Document(`<ieee1599 version="1.0">
          <general><description><main_title>IIIF example</main_title></description></general>
          <logic><spine><event id="e1"/></spine></logic>
          <notational>${group}</notational></ieee1599>`, { baseURL: `${base}piece.xml` }));
        const container = document.createElement('div');
        container.style.width = '200px';
        document.body.replaceChildren(container);
        window.seeked = [];
        window.score = createScoreView({ container, page: projection.graphicInstances[0].pages[0],
          onSeek: (ref) => window.seeked.push(ref) });
        await window.score.ready;
        return { box: container.querySelector('svg').getAttribute('viewBox'), url: container.querySelector('img').src };
      }, { base: harness.base, version, snippet });
      assert.equal(result.box, '0 0 1000 500');
      assert.match(result.url, version === 3 ? /score%2Fpage\/full\/200,100\/0\/default\.jpg$/ : /score%2Fpage\/full\/200,\/0\/default\.jpg$/);
      const box = await page.locator('img').boundingBox();
      await page.mouse.click(box.x + 28, box.y + 50);
      assert.deepEqual(await page.evaluate(() => window.seeked), ['e1']);
      await page.evaluate(() => window.score.dispose());
    }
    await page.route('**/invalid/info.json', (route) => route.fulfill({ json: { type: 'Manifest' } }));
    await page.evaluate(async (base) => {
      const { createScoreView } = await import('/src/ui/score-view.js');
      const view = createScoreView({ container: document.body, page: { url: `${base}invalid/info.json`, events: [] }, onSeek() {} });
      await view.ready.catch(() => {});
    }, harness.base);
    await page.getByRole('alert').getByText('Unsupported or invalid IIIF').waitFor();
  } finally { await page.close(); }
});

test('a notational IIIF crop and rotation request is displayed as supplied with representation-pixel hit targets', async () => {
  const page = await harness.browser.newPage();
  const request = `${harness.base}iiif/score%2Fpage/100,50,400,200/160,/90/default.jpg?source=/info.json`;
  const requested = [];
  try {
    await page.route('**/iiif/**', (route) => {
      const url = route.request().url();
      requested.push(url);
      if (url !== request) return route.fulfill({ status: 400 });
      return route.fulfill({ contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="160"><rect width="80" height="160" fill="white"/></svg>' });
    });
    await page.goto(harness.base);
    const viewBox = await page.evaluate(async (url) => {
      const { createScoreView } = await import('/src/ui/score-view.js');
      const { createPlayerProjection, parseIEEE1599Document } = await import('/src/index.js');
      const projection = createPlayerProjection(parseIEEE1599Document(`<ieee1599 version="1.0">
        <general><description><main_title>Cropped score</main_title></description></general>
        <logic><spine><event id="e1"/></spine></logic>
        <notational><graphic_instance_group description="Cropped score"><graphic_instance position_in_group="1"
          file_name="${url}" file_format="image_jpeg" encoding_format="image_jpeg" measurement_unit="pixels">
          <graphic_event event_ref="e1" upper_left_x="10" upper_left_y="20" lower_right_x="30" lower_right_y="40"/>
        </graphic_instance></graphic_instance_group></notational></ieee1599>`));
      window.seeked = [];
      const view = createScoreView({ container: document.body, page: projection.graphicInstances[0].pages[0],
        onSeek: (ref) => window.seeked.push(ref) });
      await view.ready;
      return document.querySelector('svg').getAttribute('viewBox');
    }, request);
    assert.deepEqual(requested, [request]);
    assert.equal(viewBox, '0 0 80 160');
    const box = await page.locator('img').boundingBox();
    await page.mouse.click(box.x + 20, box.y + 30);
    assert.deepEqual(await page.evaluate(() => window.seeked), ['e1']);
  } finally { await page.close(); }
});

test('pager zooms, follows pages, moves a themeable cursor and supports keyboard navigation', async () => {
  const page = await harness.browser.newPage();
  try {
    await page.goto(harness.base);
    await page.evaluate(async () => {
      const { createScorePager } = await import('/src/ui/score-pager.js');
      const image = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="500" height="200"/>')}`;
      const container = document.createElement('div');
      container.style.width = '200px';
      container.style.setProperty('--ieee1599-highlight-color', 'red');
      document.body.append(container);
      window.seeked = [];
      window.pager = createScorePager({ container, pages: [
        { url: image, events: [
          { eventRef: 'a', x1: 10, y1: 10, x2: 40, y2: 40 },
          { eventRef: 'b', x1: 60, y1: 10, x2: 90, y2: 40 }
        ] },
        { url: image, events: [{ eventRef: 'c', x1: 30, y1: 10, x2: 50, y2: 40 }] }
      ], onSeek: (ref) => window.seeked.push(ref) });
      await window.pager.ready;
      window.pager.highlight(['a']);
    });

    const unchangedWrites = await page.evaluate(() => {
      const observer = new window.MutationObserver(() => {});
      observer.observe(document.querySelector('svg'), { subtree: true, attributes: true });
      window.pager.highlight(['a']);
      const count = observer.takeRecords().length;
      observer.disconnect();
      return count;
    });
    assert.equal(unchangedWrites, 0);
    const first = page.getByRole('button', { name: 'Seek to score event a' });
    await first.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    assert.deepEqual(await page.evaluate(() => window.seeked), ['b']);
    await page.evaluate(() => window.pager.highlight(['c']));
    assert.equal(await page.evaluate(() => window.pager.pageIndex), 0, 'Following must not remove the keyboard-focused event');
    await page.getByLabel('Zoom').fill('2');
    await page.evaluate(() => window.pager.highlight(['a']));
    assert.equal(await page.evaluate(() => window.pager.zoom), 2);
    assert.equal(await page.locator('img').evaluate((image) => image.getBoundingClientRect().width), 400);
    assert.equal(await page.locator('rect[aria-pressed=true]').evaluate((rect) => window.getComputedStyle(rect).fill), 'rgb(255, 0, 0)');
    await page.evaluate(() => window.pager.highlight(['c']));
    await page.getByRole('status').getByText('Page 2 of 2').waitFor();
    assert.equal(await page.locator('line').getAttribute('x1'), '30');
    await page.getByRole('region', { name: 'Score pages' }).focus();
    await page.keyboard.press('PageUp');
    await page.getByRole('status').getByText('Page 1 of 2').waitFor();
    await page.getByRole('button', { name: 'Next page' }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('status').getByText('Page 2 of 2').waitFor();
    assert.equal(await page.locator(':focus').getAttribute('aria-label'), 'Score pages');
    await page.getByRole('button', { name: 'Seek to score event c' }).focus();
    await page.evaluate(() => window.pager.showPage(0));
    assert.equal(await page.locator(':focus').getAttribute('aria-label'), 'Score pages');
    await page.evaluate(() => window.pager.dispose());
    assert.equal(await page.getByRole('region').count(), 0);
  } finally { await page.close(); }
});

test('score workspace supports independent notations, three panes and shared event navigation', async () => {
  const page = await harness.browser.newPage();
  try {
    await page.goto(harness.base);
    await page.evaluate(async () => {
      const { createScoreWorkspace } = await import('/src/ui/score-pager.js');
      const url = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="500" height="200"/>')}`;
      const scorePage = (ref) => ({ url, events: [{ eventRef: ref, x1: 10, y1: 10, x2: 40, y2: 40 }] });
      window.seeked = [];
      window.workspace = createScoreWorkspace({
        container: document.body,
        scores: [{ description: 'Full score', pages: [scorePage('a'), scorePage('b')] },
          { description: 'Part', pages: [scorePage('b'), scorePage('a')] }],
        onSeek: (ref) => window.seeked.push(ref)
      });
      window.secondPane = window.workspace.addScore();
      window.workspace.addScore();
    });
    const first = page.getByRole('region', { name: 'Score 1', exact: true });
    const second = page.getByRole('region', { name: 'Score 2', exact: true });
    assert.equal(await page.evaluate(() => window.workspace.count), 3);
    assert.equal(await second.getByRole('combobox').inputValue(), '1');
    await first.getByLabel('Zoom').fill('2');
    assert.equal(await second.getByLabel('Zoom').inputValue(), '1');
    await page.evaluate(() => window.workspace.highlight(['b']));
    await first.getByRole('status').getByText('Page 2 of 2').waitFor();
    await second.getByRole('status').getByText('Page 1 of 2').waitFor();
    await second.getByRole('button', { name: 'Seek to score event b' }).focus();
    await page.keyboard.press('Enter');
    assert.deepEqual(await page.evaluate(() => window.seeked), ['b']);
    await page.evaluate(() => window.workspace.highlight(['a']));
    assert.equal(await second.getByRole('status').textContent(), 'Page 1 of 2', 'focused pane does not auto-turn');
    assert.equal(await first.getByRole('status').textContent(), 'Page 1 of 2');
    await second.getByRole('combobox').focus();
    await second.getByRole('combobox').selectOption('0');
    assert.equal(await second.getByRole('combobox').evaluate((select) => select === document.activeElement), true);
    await second.getByRole('button', { name: 'Next page' }).click();
    assert.equal(await first.getByRole('status').textContent(), 'Page 1 of 2');
    await page.evaluate(() => window.workspace.removeScore(window.secondPane));
    assert.equal(await page.evaluate(() => window.workspace.count), 2);
    await page.setViewportSize({ width: 320, height: 800 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await page.evaluate(() => window.workspace.dispose());
    assert.equal(await page.locator('.ieee1599-score-workspace').count(), 0);
  } finally { await page.close(); }
});

test('one unavailable notation does not stop following or seeking in another pane', async () => {
  const page = await harness.browser.newPage();
  try {
    await page.route('**/missing-score.svg', (route) => route.fulfill({ status: 404 }));
    await page.goto(harness.base);
    await page.evaluate(async () => {
      const { createScoreWorkspace } = await import('/src/ui/score-pager.js');
      const url = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"/>')}`;
      const events = [{ eventRef: 'a', x1: 10, y1: 10, x2: 40, y2: 40 }];
      window.errors = [];
      window.seeked = [];
      window.workspace = createScoreWorkspace({ container: document.body,
        scores: [{ pages: [{ url, events }] }, { pages: [{ url: '/missing-score.svg', events }] }],
        onError: (error) => window.errors.push(error.message), onSeek: (ref) => window.seeked.push(ref) });
      window.badPane = window.workspace.addScore();
    });
    await page.waitForFunction(() => window.errors.length === 1);
    await page.evaluate(() => window.workspace.highlight(['a']));
    await page.getByRole('region', { name: 'Score 1', exact: true })
      .getByRole('button', { name: 'Seek to score event a' }).click();
    assert.deepEqual(await page.evaluate(() => window.seeked), ['a']);
    assert.deepEqual(await page.evaluate(() => window.errors), ['Could not load score image']);
    await page.evaluate(() => { window.workspace.removeScore(window.badPane); window.workspace.dispose(); });
  } finally { await page.close(); }
});

for (const shadow of [false, true]) {
  test(`pointer score seeking keeps following while keyboard navigation holds the page (${shadow ? 'shadow' : 'light'} DOM)`, async () => {
    const page = await harness.browser.newPage();
    try {
      await page.goto(harness.base);
      await page.evaluate(async (shadow) => {
        const { createScorePager } = await import('/src/ui/score-pager.js');
        const host = document.createElement('div');
        document.body.append(host);
        const tree = shadow ? host.attachShadow({ mode: 'open' }) : document;
        const container = document.createElement('div');
        (shadow ? tree : host).append(container);
        const url = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"/>')}`;
        const events = (ref) => [{ eventRef: ref, x1: 10, y1: 10, x2: 30, y2: 40 }];
        window.focusTree = tree;
        window.seeked = [];
        window.pager = createScorePager({ container, pages: [
          { url, events: [...events('a'), { eventRef: 'a2', x1: 40, y1: 10, x2: 60, y2: 40 }] },
          { url, events: events('b') }, { url, events: events('c') }
        ], onSeek: (ref) => window.seeked.push(ref) });
        await window.pager.ready;
      }, shadow);

      const note = page.getByRole('button', { name: 'Seek to score event a', exact: true });
      await note.click();
      assert.equal(await note.evaluate((element) => element === window.focusTree.activeElement), true);
      assert.equal(await note.evaluate((element) => element.matches(':focus-visible')), false);
      assert.deepEqual(await page.evaluate(() => window.seeked), ['a']);
      await page.evaluate(() => window.pager.highlight(['b']));
      assert.equal(await page.evaluate(() => window.pager.pageIndex), 1, 'a pointer seek must not hold page following');
      assert.equal(await page.evaluate(() => window.focusTree.activeElement.getAttribute('aria-label')), 'Score pages');
      await page.evaluate(() => window.pager.highlight(['c']));
      assert.equal(await page.evaluate(() => window.pager.pageIndex), 2, 'following continues without another click');

      await page.evaluate(async () => { window.pager.showPage(0); await window.pager.ready; });
      await page.getByRole('region', { name: 'Score pages' }).focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('ArrowRight');
      const secondNote = page.getByRole('button', { name: 'Seek to score event a2', exact: true });
      assert.equal(await secondNote.evaluate((element) => element === window.focusTree.activeElement
        && element.matches(':focus-visible')), true);
      await page.keyboard.press('Enter');
      await page.keyboard.press('Space');
      assert.deepEqual(await page.evaluate(() => window.seeked), ['a', 'a2', 'a2']);
      await page.evaluate(() => window.pager.highlight(['b']));
      assert.equal(await page.evaluate(() => window.pager.pageIndex), 0);
      assert.equal(await secondNote.evaluate((element) => element === window.focusTree.activeElement), true);
      await page.keyboard.press('Shift+Tab');
      await page.evaluate(() => window.pager.highlight(['b'], { follow: false }));
      assert.equal(await page.evaluate(() => window.pager.pageIndex), 0);
      await page.evaluate(() => window.pager.highlight(['b']));
      assert.equal(await page.evaluate(() => window.pager.pageIndex), 1);
      await page.evaluate(() => window.pager.dispose());
    } finally { await page.close(); }
  });
}
