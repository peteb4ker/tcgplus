// The files the extension ships, derived from manifest.json so nothing else
// has to keep its own list. Used by tools/build-dev.js, by release.yml's zip
// step and by tests/repo.test.js.
//
// Usage: node tools/runtime-files.js   # prints one repo-relative path per line

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

/**
 * manifest.json, every file it references, and everything in the options
 * page's folder (the page loads its own script and stylesheet).
 *
 * @returns {string[]} sorted repo-relative paths
 */
function runtimeFiles() {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const optionsDir = path.posix.dirname(manifest.options_page);
  const files = new Set([
    'manifest.json',
    manifest.background.service_worker,
    ...manifest.content_scripts.flatMap((cs) => [...(cs.js || []), ...(cs.css || [])]),
    ...Object.values(manifest.icons),
    ...Object.values(manifest.action.default_icon),
    ...fs
      .readdirSync(path.join(ROOT, optionsDir))
      .filter((f) => !f.startsWith('.'))
      .map((f) => `${optionsDir}/${f}`),
  ]);
  return [...files].sort();
}

module.exports = { ROOT, runtimeFiles };

if (require.main === module) console.log(runtimeFiles().join('\n'));
