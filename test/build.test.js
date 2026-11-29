'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const B = require('../tools/build-store.js');

const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8'));
const withoutBrowserKeys = (m) => {
  const c = Object.assign({}, m);
  for (const k of ['background', 'minimum_chrome_version', 'browser_specific_settings']) delete c[k];
  return c;
};

test('Firefox manifest: event page, add-on ID, no data collection, the rest as for Chrome', () => {
  const f = B.firefoxManifest(manifest);
  assert.deepEqual(f.background, { scripts: [manifest.background.service_worker] });
  assert.equal(f.minimum_chrome_version, undefined);
  const g = f.browser_specific_settings.gecko;
  assert.match(g.id, /^[a-zA-Z0-9-._]*@[a-zA-Z0-9-._]+$/);
  assert.ok(g.id.length <= 80);
  // the data collection declaration exists from Firefox 140 (for Android 142), the MAIN world content script from 128
  assert.ok(parseFloat(g.strict_min_version) >= 142);
  assert.ok(f.content_scripts.some((c) => c.world === 'MAIN'));
  assert.deepEqual(g.data_collection_permissions, { required: ['none'] });
  assert.deepEqual(withoutBrowserKeys(f), withoutBrowserKeys(manifest));
});

test('Chrome manifest has no Firefox keys', () => {
  assert.equal(manifest.browser_specific_settings, undefined);
  assert.equal(manifest.background.scripts, undefined);
  assert.ok(manifest.background.service_worker);
});
