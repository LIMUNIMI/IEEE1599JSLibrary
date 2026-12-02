/**
 * Read-only IIIF Image API 2/3 image request resolution.
 * @module ieee1599/adapters/iiif
 */

const decimal = String.raw`\d+(?:\.\d+)?`;
const regionParameter = new RegExp(String.raw`^(?:full|square|\d+,\d+,\d+,\d+|pct:${decimal},${decimal},${decimal},${decimal})$`);
const sizeParameter = new RegExp(String.raw`^(?:full|\^?(?:max|pct:${decimal}|\d+,\d*|,\d+|!\d+,\d+))$`);
const rotationParameter = new RegExp(`^!?${decimal}$`);

/** @param {string[]} parts @returns {boolean} Whether the URL already names an image representation. */
function isImageRequest(parts) {
  if (parts.length < 6 || !parts.at(-5)) return false;
  const [region, size, rotation, quality] = parts.slice(-4).map((part) => decodeURIComponent(part));
  return regionParameter.test(region) && sizeParameter.test(size) && rotationParameter.test(rotation)
    && /^[\w-]+\.[\w-]+$/.test(quality);
}

/**
 * @typedef {{maxWidth?: number, maxHeight?: number, maxArea?: number, supports?: string[]}} ImageLimits
 * @typedef {ImageLimits & {width: number, height: number, sizes?: {width: number, height: number}[],
 *   profile?: string | [string, ImageLimits?]}} ImageInformation
 */

/**
 * Pick a full-region size supported by the advertised service. Image API 3
 * defines `max` as already bounded; Image API 2's `full` does not scale.
 * @param {ImageInformation} info
 * @param {2 | 3} version
 * @returns {string} IIIF size parameter.
 */
function fullImageSize({ width, height, sizes, profile, ...info }, version) {
  const [level, description] = Array.isArray(profile) ? profile : [profile];
  const limits = version === 3 ? info : description ?? {};
  const { maxWidth, maxHeight = maxWidth, maxArea } = limits;
  if ([maxWidth, maxHeight, maxArea].some((value) => value !== undefined
    && (!Number.isSafeInteger(value) || value <= 0))) {
    throw new Error('Invalid IIIF image size limits');
  }
  /** @param {number} w @param {number} h */
  const fits = (w, h) => w <= (maxWidth ?? Infinity) && h <= (maxHeight ?? Infinity)
    && w * h <= (maxArea ?? Infinity);

  if (sizes !== undefined) {
    if (!Array.isArray(sizes)) throw new Error('Invalid IIIF image sizes');
    let largest;
    for (const size of sizes) {
      if (!Number.isSafeInteger(size?.width) || size.width <= 0
        || !Number.isSafeInteger(size?.height) || size.height <= 0) {
        throw new Error('Invalid IIIF image sizes');
      }
      if (size.width <= width && size.height <= height && fits(size.width, size.height)
        && (!largest || size.width * size.height > largest.width * largest.height)) largest = size;
    }
    if (largest) return version === 3 ? `${largest.width},${largest.height}` : `${largest.width},`;
    if (sizes.length) throw new Error('No advertised IIIF image size is within the service limits');
  }
  if (version === 3) return 'max';
  if (fits(width, height)) return 'full';
  if ((typeof level !== 'string' || !/^https?:\/\/iiif\.io\/api\/image\/2\/level[12]\.json$/.test(level))
    && (!Array.isArray(description?.supports) || !description.supports.includes('sizeByW'))) {
    throw new Error('IIIF Image API 2 service limits the full image without advertising a usable size or width-based scaling');
  }
  // Use the rounded-up height so every allowed rounding of a width request
  // remains within the service's width, height and area limits.
  let low = 0;
  let high = Math.min(width, maxWidth ?? width);
  while (low < high) {
    const w = low + Math.ceil((high - low) / 2);
    if (fits(w, Math.ceil(w * height / width))) low = w;
    else high = w - 1;
  }
  if (!low) throw new Error('IIIF Image API 2 limits leave no usable width-based size');
  return `${low},`;
}

/**
 * Resolve a service base URL or `info.json` into a full-region request at an
 * advertised or supported size. An explicit image request retains all of its
 * parameters; only its sibling `info.json` is fetched here.
 * @param {string | URL} source Absolute IIIF service, information or image request URL.
 * @param {{signal?: AbortSignal}} [options] Cancels metadata loading.
 * @returns {Promise<{url: string, width: number, height: number, version: 2 | 3}>} Image URL and original full-image dimensions, not the dimensions of the returned representation.
 * @throws {Error} For HTTP failures, unsupported versions, invalid metadata or unusable advertised sizes.
 */
export async function loadIIIFImage(source, { signal } = {}) {
  const requested = new URL(source);
  if (!/^https?:$/.test(requested.protocol)) throw new Error('IIIF requires an HTTP(S) URL');
  const infoURL = new URL(requested);
  infoURL.hash = '';
  const parts = requested.pathname.split('/');
  const explicit = isImageRequest(parts);
  if (explicit) infoURL.pathname = `${parts.slice(0, -4).join('/')}/info.json`;
  else if (!infoURL.pathname.endsWith('/info.json')) {
    infoURL.pathname = `${infoURL.pathname.replace(/\/$/, '')}/info.json`;
  }
  const response = await fetch(infoURL, { signal });
  if (!response.ok) throw new Error(`IIIF information fetch failed: HTTP ${response.status}`);
  const info = await response.json();
  const context = info?.['@context'];
  const contexts = Array.isArray(context) ? context : [context];
  const version = contexts.some((value) => typeof value === 'string' && /^https?:\/\/iiif.io\/api\/image\/3\/context.json$/.test(value))
    ? 3 : contexts.some((value) => typeof value === 'string' && /^https?:\/\/iiif.io\/api\/image\/2\/context.json$/.test(value)) ? 2 : null;
  if (!version || !Number.isSafeInteger(info.width) || info.width <= 0
    || !Number.isSafeInteger(info.height) || info.height <= 0) {
    throw new Error('Unsupported or invalid IIIF Image API information');
  }
  const id = version === 3 ? info.id : info['@id'];
  if (typeof id !== 'string' || !id) throw new Error('IIIF information is missing its service ID');
  const imageURL = new URL(id, response.url || infoURL);
  if (!/^https?:$/.test(imageURL.protocol)) throw new Error('IIIF requires an HTTP(S) service ID');
  if (explicit) return { url: requested.href, width: info.width, height: info.height, version };
  imageURL.pathname = `${imageURL.pathname.replace(/\/$/, '')}/full/${fullImageSize(info, version)}/0/default.jpg`;
  return { url: imageURL.href, width: info.width, height: info.height, version };
}
