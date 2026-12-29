'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

/** The text files that tools/build-store.js packs for the stores. */
function packedTexts() {
  const files = ['manifest.json'];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = dir + '/' + e.name;
      if (e.isDirectory()) walk(rel);
      else if (/\.(js|json|html|css)$/.test(e.name)) files.push(rel);
    }
  };
  walk('_locales');
  walk('src');
  return files;
}

test('the packages do not contain "eval", not even inside a word', () => {
  // Nothing in the extension runs a text as code. A scanner of store extensions reported it for src/i18n.js anyway,
  // most likely because of the letters in Romanian words (nevalid, evaluare), so the texts use other words.
  const files = packedTexts();
  assert.ok(files.includes('src/i18n.js') && files.includes('_locales/ro/messages.json'));
  const found = [];
  for (const f of files) {
    fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').forEach((line, i) => {
      if (/eval/i.test(line)) found.push(`${f}:${i + 1}: ${line.trim().slice(0, 80)}`);
    });
  }
  assert.deepEqual(found, []);
});
