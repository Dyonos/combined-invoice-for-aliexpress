'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const site = require('../tools/make-site.js');

const DOCS = path.join(__dirname, '..', 'docs');

test('the website in docs/ is what tools/make-site.js makes', () => {
  // A sentence changed only in docs/ would get lost the next time the pages are made.
  for (const lang of site.LANGS) {
    for (const page of ['home', 'guide']) {
      const file = site.pathOf(lang, page) + 'index.html';
      const saved = fs.readFileSync(path.join(DOCS, file), 'utf8').replace(/\r\n/g, '\n');
      assert.ok(saved === site[page](lang), `docs/${file} differs: change the text in tools/make-site.js and run it`);
    }
  }
});
