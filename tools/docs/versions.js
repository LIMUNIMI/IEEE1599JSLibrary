import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { VERSION } from '../../src/version.js';
import { releaseChannel } from '../release.js';

/** @param {string} version @returns {string} Immutable documentation directory. */
export function versionDirectory(version) {
  releaseChannel(version);
  return `v${version}`;
}

/** @param {string} left @param {string} right @returns {number} Newest first, stable before prerelease. */
export function compareVersions(left, right) {
  const split = (version) => version.split(/[.-]/);
  const a = split(left), b = split(right);
  for (let i = 0; i < 3; i++) {
    const difference = Number(b[i]) - Number(a[i]);
    if (difference) return difference;
  }
  if (!a[3] || !b[3]) return Number(Boolean(a[3])) - Number(Boolean(b[3]));
  const ranks = { alpha: 0, beta: 1, rc: 2 };
  return ranks[b[3]] - ranks[a[3]] || Number(b[4]) - Number(a[4]);
}

/** @param {string} output @returns {Promise<void>} Copy the asset-free current build before adding nested versions. */
export async function snapshotCurrent(output) {
  const target = join(output, 'versions', versionDirectory(VERSION));
  const entries = await readdir(output, { withFileTypes: true });
  await mkdir(target, { recursive: true });
  for (const entry of entries) {
    if (entry.name === 'versions' || entry.name === 'versions.json') continue;
    await cp(join(output, entry.name), join(target, entry.name), { recursive: true, dereference: false });
  }
  await writeFile(join(target, 'documentation.json'), JSON.stringify({ version: VERSION }, null, 2));
}

/** @param {string} output @returns {Promise<void>} Build selector data from actual available snapshots. */
export async function writeVersionIndex(output) {
  const versions = [];
  for (const directory of await readdir(join(output, 'versions'))) {
    const version = directory.slice(1);
    if (directory !== versionDirectory(version)) throw new Error(`Invalid documentation directory: ${directory}`);
    const metadata = JSON.parse(await readFile(join(output, 'versions', directory, 'documentation.json'), 'utf8'));
    if (metadata.version !== version) throw new Error(`Documentation identity mismatch: ${directory}`);
    versions.push(version);
  }
  versions.sort(compareVersions);
  await writeFile(join(output, 'versions.json'), JSON.stringify({
    development: { label: `Development (${VERSION})`, path: './' },
    versions: versions.map((version) => ({ version, label: `${version} (${releaseChannel(version)})`, path: `versions/${versionDirectory(version)}/` }))
  }, null, 2));
}

/** @param {string} root @param {string} version @returns {string} Accessible selector shared by guides and API pages. */
export function versionNavigation(root, version = VERSION) {
  return `<label>Documentation version <select data-doc-version aria-label="Documentation version" disabled><option>${version}</option></select></label>
<span data-doc-version-status role="status"></span>
<script type="module" src="${root}version-switcher.js"></script>`;
}
