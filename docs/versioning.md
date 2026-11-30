# Library and API versions

The current baseline is **0.1.0 alpha**, encoded as **`0.1.0-alpha.1`** in
Semantic Versioning. This is the library/API version, not the IEEE 1599 DTD
version. The vendored DTD remains 1.0.

```js
import { VERSION, RELEASE_CHANNEL } from 'ieee1599jslibrary';
console.log(VERSION);         // 0.1.0-alpha.1
console.log(RELEASE_CHANNEL); // alpha
```

## Compatibility policy

The API is experimental before 1.0. Pin an exact prerelease when building an
application. Alpha/beta/rc iterations may change contracts; record changes
and migrations in the changelog. For later 0.x stable releases, incompatible
API changes increment the minor version; patches preserve documented
contracts. At 1.0 and beyond, incompatible public API changes increment the
major version, compatible additions the minor, and fixes the patch.

Release versions use `major.minor.patch`, optionally followed by
`-alpha.N`, `-beta.N`, or `-rc.N`. Release tags are exactly `v<version>`.
`package.json` and `src/version.js` must agree. `pnpm test`,
`pnpm run release:check`, and the documentation build enforce this identity.

## Versioned documentation

The root Pages URL follows development on `main`. The **Documentation
version** selector appears in both guides and API pages. It lists development
and the available version snapshots, newest first. Switching keeps the
current page and fragment when that page exists in the destination version;
otherwise it opens that version's home page.

Version snapshots are standalone sites, including their own guides, API
reference, source modules, and asset-free examples:

```text
/                                    development documentation
/versions/v0.1.0-alpha.1/              first alpha documentation
/versions.json                       selector index
```

`pnpm run docs:build` creates the current-version snapshot for local preview.
Until a tagged release is published, that snapshot is a preview and may
change. A published release's documentation archive takes precedence over
the preview copy: later builds of `main` cannot overwrite the released docs.
Only snapshots actually available on the site appear in the selector.

The release workflow attaches `documentation-<version>.tgz` alongside the
package archive. The Pages workflow restores these archives from all
published releases, including prereleases, before deployment. It does not
rebuild historical documentation using today's tooling. Archives are checked
for unsafe paths, links, and non-public files before extraction. Failed
downloads or invalid archives fail deployment instead of silently discarding
older versions. Published releases without documentation archives are not
listed; this system does not invent historical documentation.

Keep release tags and documentation assets immutable. Deleting a release or
its documentation asset removes its archived snapshot from the next Pages
build; the current-version preview can still be present. Do not attach private
material to documentation archives.

## Preparing a release

1. Update `package.json`'s version and `src/version.js`'s `VERSION` and
   `RELEASE_CHANNEL`. Update the changelog and migration notes.
2. Run `pnpm run release:check`, lint, typecheck, Node/browser tests,
   `pnpm run types:check`, and `pnpm run test:artifacts`.
3. Build the archive with `pnpm run docs:archive` after the documentation
   build. It contains only the current version snapshot, not development or
   other versions.
4. Commit the release changes, then create and push `v<version>` when ready
   to publish. The release workflow validates the tag, passes the existing
   browser/release gates, and publishes both archives. Prerelease tags create
   GitHub prereleases, not stable releases.

The release workflow explicitly dispatches the Pages workflow after creating
the release because events created with `GITHUB_TOKEN` do not trigger other
workflows automatically. Manual release publication also refreshes Pages.
Enable **Read and write permissions** for the applicable workflow jobs and
`PAGES_DEPLOY_ENABLED=true` as described in [publishing](publishing.md).
Creating a tag is a separate publishing action; a local build does not
publish a release.
