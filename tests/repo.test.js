// Checks on the repo itself: rules that would otherwise live only in
// CLAUDE.md, where nothing stops a change from breaking them.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, runtimeFiles } = require('../tools/runtime-files.js');
const { STORAGE_KEYS } = require('../storage.js');

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const pkg = JSON.parse(read('package.json'));
const sources = runtimeFiles().filter((f) => /\.(js|css|html)$/.test(f));

test('manifest has the fields Chrome and the Web Store need', () => {
  assert.equal(manifest.manifest_version, 3);
  for (const f of ['name', 'version', 'description']) assert.ok(manifest[f], `missing ${f}`);
  assert.equal(manifest.version, pkg.version, 'manifest.json and package.json versions differ');
});

test('every file the extension ships exists', () => {
  for (const f of runtimeFiles()) assert.ok(fs.statSync(path.join(ROOT, f)).isFile(), f);
});

test('scripts and styles the options page loads are shipped', () => {
  const dir = path.posix.dirname(manifest.options_page);
  const refs = [...read(manifest.options_page).matchAll(/(?:<script[^>]*\ssrc|<link[^>]*\shref)="([^"]+)"/g)];
  assert.ok(refs.length > 0, 'found no scripts or styles in the options page');
  for (const [, ref] of refs) {
    const file = path.posix.normalize(`${dir}/${ref}`);
    assert.ok(runtimeFiles().includes(file), `${manifest.options_page} loads ${ref}, which isn't shipped`);
  }
});

test('lib.js and storage.js load before the scripts that use them', () => {
  for (const { js } of manifest.content_scripts) assert.deepEqual(js.slice(0, 2), ['lib.js', 'storage.js']);
});

test('host permissions are exactly the TCGplayer hosts the code uses', () => {
  const granted = manifest.host_permissions.map((p) => new URL(p).host).sort();
  const pages = manifest.content_scripts.flatMap((cs) => cs.matches.map((p) => new URL(p).host));
  const used = new Set();
  for (const f of sources) {
    for (const [, host] of read(f).matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) {
      // The options page links to the project on GitHub.
      if (host === 'github.com' && f === manifest.options_page) continue;
      assert.match(host, /(^|\.)tcgplayer\.com$/, `${f} refers to ${host}; TCGPlus only talks to TCGplayer`);
      if (!pages.includes(host)) used.add(host);
    }
  }
  assert.deepEqual([...used].sort(), granted);
});

test('the privacy policy names every host the extension calls', () => {
  const policy = read('docs/privacy.md');
  for (const p of manifest.host_permissions) assert.ok(policy.includes(p), `docs/privacy.md doesn't mention ${p}`);
});

test('no selector relies on Vue scope hashes', () => {
  for (const f of sources) assert.doesNotMatch(read(f), /data-v-[0-9a-f]{6,}/i, f);
});

test('content.css only applies through tcgplus- classes', () => {
  const css = read('content.css').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, prelude] of css.matchAll(/([^{}]+)\{/g)) {
    const rule = prelude.trim();
    // At-rules, and the steps inside @keyframes.
    if (rule.startsWith('@') || /^(from|to|[\d.]+%)/.test(rule)) continue;
    // Split on commas that aren't inside :is(...) or :not(...).
    for (const selector of rule.split(/,(?![^(]*\))/)) {
      assert.match(selector, /\.tcgplus-/, `"${selector.trim()}" styles TCGplayer's own markup`);
    }
  }
});

test('storage keys share the tcgplus. namespace', () => {
  for (const key of Object.values(STORAGE_KEYS)) assert.match(key, /^tcgplus\./);
});

test('the extension has no runtime dependencies', () => {
  assert.deepEqual(Object.keys(pkg.dependencies || {}), []);
});

// The Web Store rejected v0.8.0 for listing games in the copy ("Yellow Argon").
test('store copy names no individual games', () => {
  const games =
    /pok[eé]mon|magic: the gathering|\bmtg\b|yu-?gi-?oh|lorcana|one piece|flesh and blood|digimon|riftbound/i;
  assert.doesNotMatch(read('docs/store/listing-description.md'), games);
  assert.doesNotMatch(manifest.description, games);
});

test('main-health watches every workflow that runs on main or on a release tag', () => {
  const dir = '.github/workflows';
  const health = read(`${dir}/main-health.yml`);
  for (const f of fs.readdirSync(path.join(ROOT, dir))) {
    const yml = read(`${dir}/${f}`);
    if (!/^ {2}push:/m.test(yml)) continue;
    const name = /^name: (.+)$/m.exec(yml)[1];
    assert.ok(health.includes(`'${name}'`), `add '${name}' (${f}) to main-health.yml`);
  }
});

// Files over 200 lines are followed less reliably, and a rule whose paths
// match nothing silently never loads.
test('agent guidance stays short and points at files that exist', () => {
  assert.ok(read('CLAUDE.md').split('\n').length <= 200, 'move detail from CLAUDE.md to .claude/rules/ or a skill');
  for (const f of fs.readdirSync(path.join(ROOT, '.claude/rules'))) {
    const frontmatter = /^---\npaths:\n([\s\S]*?)\n---/.exec(read(`.claude/rules/${f}`));
    assert.ok(frontmatter, `${f} has no paths, so it would load in every session`);
    for (const [, pattern] of frontmatter[1].matchAll(/- '([^']+)'/g)) {
      const target = pattern.replace(/\/\*.*$/, '');
      assert.ok(fs.existsSync(path.join(ROOT, target)), `${f}: nothing matches ${pattern}`);
    }
  }
});
