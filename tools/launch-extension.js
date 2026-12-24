// @ts-check
// Launches headless Chromium with the unpacked extension loaded. The one
// launcher for the e2e suite, the selector audit and the demo recorder.

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { chromium } = require('@playwright/test');

const EXT_PATH = path.resolve(__dirname, '..');

// Live tcgplayer.com turns away the default "HeadlessChrome" user agent. Pass
// this when visiting the real site; the mocked e2e suite doesn't need it.
const REAL_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

let warned = false;

/**
 * Undefined when the Chromium build this Playwright version pins is installed,
 * so Playwright uses it. Otherwise the newest other build in the same browsers
 * folder: cloud sessions ship one that can be a few builds behind (#242).
 *
 * @returns {string | undefined}
 */
function fallbackExecutable() {
  const pinned = chromium.executablePath();
  if (fs.existsSync(pinned)) return undefined;
  // <browsers folder>/chromium-<build>/<path inside the build>
  const m = /^(.*[\\/])chromium-(\d+)([\\/].*)$/.exec(pinned);
  if (!m || !fs.existsSync(m[1])) return undefined;
  const [, browsers, pinnedBuild, inner] = m;
  const build = fs
    .readdirSync(browsers)
    .map((d) => Number((/^chromium-(\d+)$/.exec(d) || [])[1]))
    .filter((n) => n && fs.existsSync(`${browsers}chromium-${n}${inner}`))
    .sort((a, b) => b - a)[0];
  if (!build) return undefined;
  if (!warned) console.warn(`Chromium build ${pinnedBuild} isn't installed; using build ${build} instead.`);
  warned = true;
  return `${browsers}chromium-${build}${inner}`;
}

/**
 * `channel: 'chromium'` matters: installed Chrome doesn't load
 * `--load-extension` reliably. The caller closes `ctx`.
 *
 * @param {import('@playwright/test').BrowserContextOptions & { args?: string[] }} [options]
 *   extra context options; `args` are added to the ones that load the extension
 */
async function launchWithExtension({ args = [], ...options } = {}) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcgplus-'));
  const ctx = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium',
    executablePath: fallbackExecutable(),
    args: [
      '--headless=new',
      `--disable-extensions-except=${EXT_PATH}`,
      `--load-extension=${EXT_PATH}`,
      '--no-default-browser-check',
      '--no-first-run',
      ...args,
    ],
    ...options,
  });
  return { ctx, userDataDir };
}

module.exports = { launchWithExtension, EXT_PATH, REAL_USER_AGENT };
