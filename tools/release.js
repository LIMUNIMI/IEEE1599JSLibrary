import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { VERSION, RELEASE_CHANNEL } from '../src/version.js';

/** @param {string} version @returns {string} Stable or prerelease maturity. */
export function releaseChannel(version) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(alpha|beta|rc)\.(0|[1-9]\d*))?$/.exec(version);
  if (!match) throw new Error(`Unsupported release version: ${version}`);
  return match[4] ?? 'stable';
}

/** @param {string} version @param {string} [tag] @returns {void} */
export function checkRelease(version, tag) {
  const channel = releaseChannel(version);
  if (version !== VERSION || channel !== RELEASE_CHANNEL) throw new Error('Package and src/version.js release identities differ');
  if (tag && tag !== `v${version}`) throw new Error(`Release tag must be v${version}, not ${tag}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  checkRelease(version, process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : undefined);
  console.info(`Validated ${version} (${RELEASE_CHANNEL})`);
}
