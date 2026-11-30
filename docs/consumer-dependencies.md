# Dependencies for library users

**The core library requires no Node modules at runtime.** It is native
JavaScript ES modules. The document model, timelines, buffered Web Audio,
streaming transport, diagnostics, optional UI and IIIF adapter use platform
APIs rather than third-party runtime packages.

The library is not currently published to npm. Download the package archive
from a tagged GitHub Release and install it in your application:

```text
pnpm add ./ieee1599jslibrary-0.1.0-alpha.1.tgz
```

This installs the library, not its development dependencies. Its package
includes JavaScript and generated TypeScript declarations; consumers do not
need to run the repository's build or prepack scripts. Applications can also
serve a checkout's `src/` modules directly without installing packages.
Browser-native XML/media APIs are still required for the corresponding
features; Node can import the library, but does not itself provide browser
playback or `DOMParser`.

## Optional media integration

| Use | Additional runtime package |
| --- | --- |
| Model, XML projection, timelines, buffered Web Audio, UI, IIIF | None |
| Streaming audio with a host-provided encoded-packet iterator | None in the library; your host chooses its packet reader |
| MP4/MOV container reading through the optional adapter | `mediabunny`, compatible with the declared `^1.66.1` optional peer |
| DmITE or La Catedral example video playback | Mediabunny, provided by their pinned browser import map |

To use the adapter in a bundler application, install the optional peer and
inject it:

```js
import * as mediabunny from 'mediabunny';
import { openMediabunnyInput } from 'ieee1599jslibrary/adapters/mediabunny';

const input = await openMediabunnyInput({ mediabunny, source: videoURL });
// Read the tracks/packets using your application's native media pipeline.
input.dispose();
```

The core entry point never imports Mediabunny, and installing the package
does not automatically install this optional peer. A browser import map can
provide it instead of `node_modules`; the examples' CDN use requires internet
access but does not upload private recordings.

## Development-only tools

`@eslint/js` and `eslint` lint the repository; `typescript` checks JSDoc and
generates declarations; `typedoc` and `marked` build the documentation;
`playwright-core` runs browser tests. Mediabunny is also installed as a
development dependency so its adapter can be checked and tested. None of
these tools is needed merely to consume the library.

For development in this repository use `pnpm install --frozen-lockfile`.
`pnpm install --prod` omits the development toolchain, so documentation,
lint, types and test scripts are not expected to run afterward.

## Executable audit

`pnpm run test:artifacts` packs the real library, installs the archive into a
fresh temporary consumer with `pnpm install --prod --ignore-scripts`, imports
every JavaScript export, and checks that Mediabunny and the development
toolchain are absent. It also verifies the installed version, bundled
declarations, worklet loading, and private-asset exclusions. This is separate
from testing imports inside the development checkout, where optional/dev
packages are already present.
