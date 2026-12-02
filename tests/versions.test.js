import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { VERSION, RELEASE_CHANNEL } from '../src/index.js';
import { checkRelease, releaseChannel } from '../tools/release.js';
import { compareVersions, snapshotCurrent, versionDirectory, writeVersionIndex } from '../tools/docs/versions.js';
import { restoreArchive, validateArchiveEntries } from '../tools/docs/releases.js';
import { EXAMPLE_FILES } from '../tools/docs/site.js';

test('package, exported API and release tag share one SemVer identity', async () => {
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(VERSION, version);
  assert.equal(RELEASE_CHANNEL, releaseChannel(version));
  checkRelease(version, `v${version}`);
  assert.throws(() => checkRelease(version, `v${version}-mismatch`), /Release tag/);
  for (const invalid of ['../0.1.0', '0.1', '01.1.0', '0.1.0-alpha', '0.1.0-alpha.01']) {
    assert.throws(() => versionDirectory(invalid), /Unsupported release version/);
  }
});

test('documentation sorts numeric releases, maturity and prerelease sequence correctly', () => {
  const versions = ['0.1.0-alpha.2', '0.1.0', '0.1.0-rc.1', '0.1.0-alpha.10', '0.2.0-beta.1'];
  assert.deepEqual(versions.sort(compareVersions),
    ['0.2.0-beta.1', '0.1.0', '0.1.0-rc.1', '0.1.0-alpha.10', '0.1.0-alpha.2']);
});

test('documentation snapshots remain standalone and released archives override mutable preview copies', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ieee1599-version-test-'));
  try {
    const output = join(root, 'site');
    await mkdir(join(output, 'docs'), { recursive: true });
    await writeFile(join(output, 'index.html'), 'current development');
    await writeFile(join(output, 'docs', 'guide.html'), 'current guide');
    await snapshotCurrent(output);
    await writeVersionIndex(output);
    assert.equal(await readFile(join(output, 'versions', versionDirectory(VERSION), 'docs', 'guide.html'), 'utf8'), 'current guide');
    const released = join(root, 'release');
    const directory = versionDirectory(VERSION);
    await mkdir(join(released, directory), { recursive: true });
    await writeFile(join(released, directory, 'index.html'), 'frozen release');
    await writeFile(join(released, directory, 'documentation.json'), JSON.stringify({ version: VERSION }));
    const archive = join(root, 'docs.tgz');
    execFileSync('tar', ['-czf', archive, '-C', released, directory]);
    await restoreArchive(output, archive, VERSION);
    await writeVersionIndex(output);
    assert.equal(await readFile(join(output, 'index.html'), 'utf8'), 'current development');
    assert.equal(await readFile(join(output, 'versions', directory, 'index.html'), 'utf8'), 'frozen release');
    const index = JSON.parse(await readFile(join(output, 'versions.json'), 'utf8'));
    assert.equal(index.versions[0].path, `versions/${directory}/`);
    assert.equal(index.development.path, './');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('restoring documentation rejects traversal and private asset paths', () => {
  const prefix = `${versionDirectory(VERSION)}/`;
  validateArchiveEntries([prefix, `${prefix}api/index.html`, `${prefix}api/assets/main.js`,
    `${prefix}examples/dmite/knob.js`, `${prefix}examples/retired-player/main.js`], VERSION);
  for (const file of ['../../outside', 'examples/assets/private.xml', 'examples/dmite/assets/params.xml',
    'examples/dmite/assets/private.js', 'examples/retired-player/materials/private.html',
    'node_modules/anything.js', 'versions/v0.0.1/index.html']) {
    assert.throws(() => validateArchiveEntries([`${prefix}${file}`], VERSION));
  }
  assert.throws(() => validateArchiveEntries(['/outside'], VERSION), /Unsafe/);
});

test('historical public examples remain restorable when the current example allowlist changes', () => {
  const file = 'tests/fixtures/all-layers.xml';
  const index = EXAMPLE_FILES.indexOf(file);
  try {
    EXAMPLE_FILES.splice(index, 1);
    validateArchiveEntries([`${versionDirectory(VERSION)}/${file}`], VERSION);
  } finally {
    EXAMPLE_FILES.splice(index, 0, file);
  }
  assert.throws(() => validateArchiveEntries([
    `${versionDirectory(VERSION)}/examples/dmite/assets/`
  ], VERSION), /Private directory/);
});
