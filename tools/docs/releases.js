import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { VERSION } from '../../src/version.js';
import { EXAMPLE_FILES } from './site.js';
import { versionDirectory, writeVersionIndex } from './versions.js';

/** @param {string[]} entries @param {string} version @returns {void} Reject non-site files and traversal before extracting. */
export function validateArchiveEntries(entries, version) {
  const prefix = `${versionDirectory(version)}/`;
  for (const path of entries) {
    if (!path.startsWith(prefix) || path.includes('\\') || path.split('/').some((part) => part === '..' || part === '.')) {
      throw new Error(`Unsafe documentation archive path: ${path}`);
    }
    const file = path.slice(prefix.length);
    if (!file || file.endsWith('/')) continue;
    if (/^examples\/(?:[^/]+\/)*(?:assets|local|materials|node_modules|corpus-report)(?:\/|$)/.test(file)) {
      throw new Error(`Private directory in documentation archive: ${file}`);
    }
    const allowed = /^(?:api\/.*|docs\/[^/]+\.html|src\/.*\.js)$/.test(file)
      || /^examples\/(?:[\w-]+\/)*[\w.-]+\.(?:js|css|html)$/.test(file)
      || ['index.html', 'README.html', 'AGENTS.html', 'CHANGELOG.html', 'schema/README.html',
        'examples/dmite/README.html', 'examples/la-catedral/README.html', 'site.css', 'version-switcher.js',
        'documentation.json', 'schema/ieee1599.dtd', 'LICENSE', '.nojekyll'].includes(file)
      || EXAMPLE_FILES.includes(file);
    if (!allowed) throw new Error(`Non-public file in documentation archive: ${file}`);
  }
}

/** @param {string} output @param {string} archive @param {string} version @returns {Promise<void>} */
export async function restoreArchive(output, archive, version) {
  const entries = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' }).trim().split(/\r?\n/);
  validateArchiveEntries(entries, version);
  const details = execFileSync('tar', ['-tvzf', archive], { encoding: 'utf8' }).trim().split(/\r?\n/);
  if (details.some((entry) => !/^[-d]/.test(entry))) throw new Error('Documentation archives cannot contain links or special files');
  const temporary = await mkdtemp(join(tmpdir(), 'ieee1599-docs-'));
  try {
    execFileSync('tar', ['-xzf', archive, '-C', temporary]);
    const directory = versionDirectory(version);
    const snapshot = join(temporary, directory);
    const metadata = JSON.parse(await readFile(join(snapshot, 'documentation.json'), 'utf8'));
    if (metadata.version !== version) throw new Error(`Documentation version mismatch: ${version}`);
    const destination = join(output, 'versions', directory);
    await rm(destination, { recursive: true, force: true });
    await cp(snapshot, destination, { recursive: true });
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

/** @returns {Promise<void>} Download only exact documentation assets attached to published version releases. */
async function restoreReleases() {
  const repository = process.env.GH_REPO;
  if (!repository || !/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('Set GH_REPO to owner/repository');
  const pages = JSON.parse(execFileSync('gh', ['api', '--paginate', '--slurp', `repos/${repository}/releases`],
    { encoding: 'utf8', env: { ...process.env, GH_PAGER: '' } }));
  const temporary = await mkdtemp(join(tmpdir(), 'ieee1599-releases-'));
  try {
    for (const release of pages.flat()) {
      if (release.draft || !/^v\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.\d+)?$/.test(release.tag_name)) continue;
      const version = release.tag_name.slice(1);
      const filename = `documentation-${version}.tgz`;
      if (!release.assets.some((asset) => asset.name === filename)) continue;
      execFileSync('gh', ['release', 'download', release.tag_name, '--repo', repository,
        '--pattern', filename, '--dir', temporary], { env: { ...process.env, GH_PAGER: '' }, stdio: 'inherit' });
      await restoreArchive(resolve('_site'), join(temporary, filename), version);
    }
    await writeVersionIndex(resolve('_site'));
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === 'archive') {
    await mkdir('dist', { recursive: true });
    execFileSync('tar', ['-czf', resolve('dist', `documentation-${VERSION}.tgz`),
      '-C', resolve('_site', 'versions'), versionDirectory(VERSION)]);
  } else if (process.argv[2] === 'restore') {
    await restoreReleases();
  } else throw new Error('Use archive or restore');
}
