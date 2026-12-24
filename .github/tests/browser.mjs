// The browser of the checks. BROWSER=chromium (default) | firefox | webkit, the engine of every iPhone browser.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
export const ENGINE = process.env.BROWSER || 'chromium';

export async function launch() {
  const playwright = require('playwright');
  return playwright[ENGINE].launch();
}

// A page that remembers its errors; the test ends with `assert.deepEqual(page.errors, [])`.
export async function open(browser, url, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
  const page = await context.newPage();
  watch(page);
  await page.goto(url);
  return page;
}

// A check closes the pages of its base (`url`): an open page keeps moving and holds up to a gigabyte.
export const shut = (browser, url) => Promise.all(browser.contexts().filter((c) => c.pages().some((p) => p.url().startsWith(url))).map((c) => c.close()));

export function watch(page) {
  page.errors = [];
  // Not errors. «ResizeObserver loop»: one size changed another, the browser tells about it a frame later. «due to access
  // control checks»: WebKit about a load cut off by leaving the page; before a real refusal it writes «… is not allowed».
  page.on('pageerror', (e) => { if (!/ResizeObserver loop|due to access control checks/.test(e.message)) page.errors.push(e.message); });
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) page.errors.push(m.text()); });
}

// `what`: words, or a function that makes them at the end.
export async function until(what, check, ms = 5000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await check();
    if (v) return v;
    if (Date.now() > end) throw new Error('did not happen in ' + ms + ' ms: ' + (typeof what === 'function' ? what() : what));
    await new Promise((ok) => setTimeout(ok, 30));
  }
}
