'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/settings.js');

test('the default settings contain no company (public version)', () => {
  assert.equal(S.DEFAULTS.profiles.length, 1);
  for (const [k, v] of Object.entries(S.DEFAULTS.profiles[0])) if (k !== 'id') assert.equal(v, '', k);
  assert.equal(S.DEFAULTS.lang, 'en');
  assert.equal(S.DEFAULTS.euDefault, false);
});

test('settings backup: export and import', () => {
  const settings = Object.assign({}, S.DEFAULTS, {
    lang: 'sk',
    profileId: 'a',
    profiles: [{ id: 'a', name: 'Company A', street: 'Street 1', city: '00000 City', country: 'Slovakia', ico: '1', dic: '2', icdph: 'SK2' }],
    invoiceNote: '',
  });
  const file = JSON.parse(JSON.stringify(S.toExport(settings)));
  const back = S.fromExport(file);
  assert.equal(back.lang, 'sk');
  assert.equal(back.invoiceNote, '');
  assert.deepEqual(back.profiles, settings.profiles);

  // a foreign file or empty companies are rejected, unknown fields are left out
  assert.equal(S.fromExport({ app: 'other-app', settings: {} }), null);
  assert.equal(S.fromExport({ app: 'combined-invoice-for-aliexpress', settings: { profiles: [] } }), null);
  const partial = S.fromExport({ app: 'combined-invoice-for-aliexpress', settings: { euDefault: true, hack: 1, profiles: [{ name: 'X' }] } });
  assert.deepEqual(Object.keys(partial).sort(), ['euDefault', 'profiles']);
  assert.equal(partial.profiles[0].id, 'p1');
  assert.equal(partial.profiles[0].ico, '');
});

test('settings backup keeps a valid logo and drops anything else', () => {
  const logo = 'data:image/png;base64,iVBORw0KGgo=';
  const back = S.fromExport({ app: 'combined-invoice-for-aliexpress', settings: { profiles: [
    { id: 'a', name: 'A', logo },
    { id: 'b', name: 'B', logo: 'javascript:alert(1)' },
  ] } });
  assert.equal(back.profiles[0].logo, logo);
  assert.equal(back.profiles[1].logo, undefined);
  assert.equal(S.DEFAULTS.invoiceNote, '');
});

test('document defaults: "Invoice", automatic numbers, the company currency on, no signatures', () => {
  assert.equal(S.DEFAULTS.title, 'Invoice');
  assert.equal(S.DEFAULTS.numbering, 'auto');
  assert.equal(S.DEFAULTS.seriesFormat, 'YYYY/NNNN');
  assert.equal(S.DEFAULTS.localCurrency, true);
  assert.deepEqual([S.DEFAULTS.show.net, S.DEFAULTS.show.sign], [false, false]);
  assert.deepEqual([S.DEFAULTS.signMadeBy, S.DEFAULTS.signApprovedBy, S.DEFAULTS.signPosting], ['', '', '']);
  // a backup keeps them
  const s = Object.assign({}, S.DEFAULTS, { numbering: 'series', seriesFormat: 'FA-NNNN', localCurrency: false, signPosting: '501 / 321' });
  const back = S.fromExport(JSON.parse(JSON.stringify(S.toExport(s))));
  assert.deepEqual([back.numbering, back.seriesFormat, back.localCurrency, back.signPosting], ['series', 'FA-NNNN', false, '501 / 321']);
});

test('settings backup carries the next numbers of the own number series and the documents made', () => {
  const kept = {
    series: { 2026: 15, '': 4 },
    invoiced: { 'invoice:8000000000100007': { n: '2026/0014', d: '2026-12-03' } },
  };
  const file = JSON.parse(JSON.stringify(S.toExport(S.DEFAULTS, kept)));
  assert.equal(S.fromExport(file).numbering, 'auto');
  assert.deepEqual(S.seriesFromExport(file), { 2026: 15, '': 4 });
  assert.deepEqual(S.invoicedFromExport(file), kept.invoiced);
  // nothing kept: the file is the same as before
  const plain = S.toExport(S.DEFAULTS, { series: {}, invoiced: {} });
  assert.deepEqual(Object.keys(plain), ['app', 'version', 'settings']);
  assert.deepEqual(Object.keys(S.toExport(S.DEFAULTS)), ['app', 'version', 'settings']);
  assert.deepEqual([S.seriesFromExport(plain), S.invoicedFromExport(plain)], [{}, {}]);
  // damaged next numbers and the parts of a file of another app are left out
  const app = 'combined-invoice-for-aliexpress';
  assert.deepEqual(S.seriesFromExport({ app, series: { 2025: 0, 26: 5, 2027: 2.5, 2028: '7', x: 3, 2029: 'a' } }), { 2028: 7 });
  assert.deepEqual(S.seriesFromExport({ app: 'other', series: { 2026: 5 } }), {});
  assert.deepEqual(S.invoicedFromExport({ app: 'other', invoiced: kept.invoiced }), {});
  assert.deepEqual(S.invoicedFromExport({ app, invoiced: [1, 2] }), {});
  // the numbers of the browser and of a backup together: a number never goes back
  const next = { 2026: 20, '': 2 };
  assert.deepEqual(S.mergeSeries(next, { 2026: 15, '': 4, 2025: 9 }), { 2026: 20, '': 4, 2025: 9 });
  assert.deepEqual(next, { 2026: 20, '': 2 });
});
