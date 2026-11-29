// Store packages: node tools/build-store.js
// -> dist/combined-invoice-for-aliexpress-<version>.zip          Chrome Web Store and Microsoft Edge Add-ons
// -> dist/combined-invoice-for-aliexpress-<version>-firefox.zip  Firefox Add-ons (addons.mozilla.org)
// Both contain the same files (manifest, _locales, icons, src; no tests or tools). The Firefox package gets its own
// manifest.json, made from manifest.json by firefoxManifest().
//
// Before packaging it checks that:
//  - the default settings contain no company,
//  - no file contains a string from the denylist (the author's personal data). The list is outside
//    the repository: the path in ALIFA_DENYLIST, otherwise ../ali-faktura-denylist.txt next to the extension folder.
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');
const INCLUDE = ['manifest.json', '_locales', 'icons', 'src'];

// Firefox: the add-on ID stays the same for good (Firefox Add-ons knows the extension by it). Firefox Add-ons requires
// the data collection declaration from new extensions; Firefox knows it from 140, Firefox for Android from 142, and
// the linter of Firefox Add-ons checks both (the content script in the page's MAIN world needs 128).
const GECKO_ID = 'combined-invoice-for-aliexpress@dyonos';
const FIREFOX_MIN = '142.0';

/**
 * manifest.json for Firefox: the background script runs as an event page there (Firefox has no extension service
 * workers), the add-on ID and the lowest version go to browser_specific_settings, and the extension declares that it
 * collects and sends no data. Everything else is the same as for Chrome.
 */
function firefoxManifest(manifest) {
  const m = JSON.parse(JSON.stringify(manifest));
  delete m.minimum_chrome_version;
  m.background = { scripts: [manifest.background.service_worker] };
  m.browser_specific_settings = {
    gecko: { id: GECKO_ID, strict_min_version: FIREFOX_MIN, data_collection_permissions: { required: ['none'] } },
  };
  return m;
}

function walk(rel) {
  const abs = path.join(ROOT, rel);
  if (fs.statSync(abs).isDirectory()) {
    return fs.readdirSync(abs).sort().flatMap((name) => walk(path.posix.join(rel, name)));
  }
  return [rel];
}

function fail(msg) {
  console.error('ERROR: ' + msg);
  process.exit(1);
}

// ---------------------------------------------------------------- checks

function check(files, manifest) {
  const S = require('../src/settings.js');
  for (const p of S.DEFAULTS.profiles) {
    for (const [k, v] of Object.entries(p)) if (k !== 'id' && v) fail(`the default company has a value in the field ${k}`);
  }

  const denyPath = process.env.ALIFA_DENYLIST || path.join(ROOT, '..', 'ali-faktura-denylist.txt');
  if (fs.existsSync(denyPath)) {
    const deny = fs.readFileSync(denyPath, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
    for (const f of files) {
      const text = fs.readFileSync(path.join(ROOT, f), 'latin1') + fs.readFileSync(path.join(ROOT, f), 'utf8');
      for (const d of deny) if (text.includes(d)) fail(`${f} contains a denylisted string (${d.length} characters, line ${deny.indexOf(d) + 1} of the list)`);
    }
    console.log(`personal data check: ${files.length} files, ${deny.length} denylisted strings, OK`);
  } else {
    console.warn('WARNING: denylist not found (' + denyPath + '), personal data check skipped');
  }

  for (const key of ['name', 'description']) {
    const m = String(manifest[key]).match(/^__MSG_(\w+)__$/);
    if (m && !fs.existsSync(path.join(ROOT, '_locales', manifest.default_locale, 'messages.json'))) fail('missing _locales for ' + key);
  }
}

// ---------------------------------------------------------------- ZIP (deflate, UTF-8 names, "/" separators)

const CRC_TABLE = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

// fixed time in the ZIP (2026-01-01 00:00), so the same files always give the same package
const DOS_TIME = 0;
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;

/** [{ name, data }] -> ZIP file contents */
function zip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name: fileName, data } of entries) {
    const comp = zlib.deflateRawSync(data, { level: 9 });
    const name = Buffer.from(fileName, 'utf8');
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, comp);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comp.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += local.length + name.length + comp.length;
  }
  const cdSize = centrals.reduce((a, b) => a + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cdSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

// ---------------------------------------------------------------- packages

function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const files = INCLUDE.flatMap(walk);
  check(files, manifest);

  const entries = files.map((f) => ({ name: f, data: fs.readFileSync(path.join(ROOT, f)) }));
  const firefox = entries.map((e) => (e.name === 'manifest.json'
    ? { name: e.name, data: Buffer.from(JSON.stringify(firefoxManifest(manifest), null, 2) + '\n', 'utf8') }
    : e));
  const base = path.join(ROOT, 'dist', `combined-invoice-for-aliexpress-${manifest.version}`);
  fs.mkdirSync(path.dirname(base), { recursive: true });
  for (const [out, list] of [[base + '.zip', entries], [base + '-firefox.zip', firefox]]) {
    fs.writeFileSync(out, zip(list));
    console.log(`${path.relative(ROOT, out)}: ${list.length} files, ${(fs.statSync(out).size / 1024).toFixed(1)} kB`);
  }
}

if (require.main === module) main();

module.exports = { firefoxManifest, GECKO_ID, FIREFOX_MIN };
