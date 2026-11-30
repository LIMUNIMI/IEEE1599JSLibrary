const selector = document.querySelector('[data-doc-version]');
const status = document.querySelector('[data-doc-version-status]');
const script = document.querySelector('script[src$="version-switcher.js"]');

if (selector instanceof HTMLSelectElement && script instanceof window.HTMLScriptElement) {
  const snapshotRoot = new URL('./', script.src);
  const archive = /\/versions\/v[^/]+\/$/.test(snapshotRoot.pathname);
  const siteRoot = archive ? new URL('../../', snapshotRoot) : snapshotRoot;
  const currentPage = location.pathname.slice(snapshotRoot.pathname.length);
  try {
    const response = await fetch(new URL('versions.json', siteRoot));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const index = await response.json();
    const items = [index.development, ...index.versions];
    for (const item of items) {
      const url = new URL(item.path, siteRoot);
      if (url.origin !== siteRoot.origin || !url.pathname.startsWith(siteRoot.pathname)) {
        throw new Error('Invalid documentation destination');
      }
    }
    selector.replaceChildren(...items.map((item) => {
      const option = new Option(item.label, item.path);
      option.selected = new URL(item.path, siteRoot).href === snapshotRoot.href;
      return option;
    }));
    selector.disabled = false;
    selector.addEventListener('change', async () => {
      selector.disabled = true;
      try {
        const destinationRoot = new URL(selector.value, siteRoot);
        const destination = new URL(currentPage || 'index.html', destinationRoot);
        const exists = await fetch(destination, { method: 'HEAD' });
        if (exists.ok) location.assign(`${destination.href}${location.hash}`);
        else if (exists.status === 404) location.assign(destinationRoot.href);
        else throw new Error(`HTTP ${exists.status}`);
      } catch (error) {
        if (status) status.textContent = `Cannot switch documentation: ${error instanceof Error ? error.message : String(error)}`;
        selector.disabled = false;
      }
    });
  } catch (error) {
    if (status) status.textContent = `Version list unavailable: ${error instanceof Error ? error.message : String(error)}`;
  }
}
