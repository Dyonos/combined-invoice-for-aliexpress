'use strict';
// What the documents carry for the accounts: titles, the tax point, the VAT of a credit note, the own number series,
// the amounts in the currency of the company's country, the supplier by country and the signature block.
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../src/core.js');
const D = require('../src/documents.js');
const I = require('../src/i18n.js');
const S = require('../src/settings.js');
const F = require('./fixtures/receipts.js');

const sk = { id: 'sk', name: 'Example Trading s.r.o.', street: 'Hlavná 1', city: '811 01 Bratislava', country: 'Slovakia', ico: '12345678', dic: '2020123456', icdph: 'SK2020123456' };
const cz = { id: 'cz', name: 'Example s.r.o.', street: 'Hlavní 1', city: '110 00 Praha', country: '', ico: '12345678', dic: 'CZ12345678', icdph: '' };
const ru = { id: 'ru', name: 'Example LLC', street: '', city: 'Moscow', country: 'RU', ico: '', dic: '', icdph: '' };
const kr = { id: 'kr', name: 'Example Co., Ltd.', street: '', city: 'Seoul', country: 'KR', ico: '', dic: '', icdph: '' };

function build(draft, extra, settingsExtra) {
  const settings = Object.assign({}, S.DEFAULTS, { profileId: 'sk', profiles: [sk, cz, ru, kr] }, settingsExtra);
  return D.buildDocuments(D.draftParts(draft), Object.assign({
    lang: 'en', settings, profileId: 'sk', title: 'Invoice', mode: 'detail', euWarehouse: false, shipNote: false,
    docType: 'invoice', show: { stores: true }, date: '', today: '2026-11-23', edits: {}, numbers: {},
  }, extra));
}

const spaces = (s) => String(s).replace(/\s/g, ' ');
// the LED strip of 9 Aug 2026 (€6.12, VAT €1.14) paid back
const refundDraft = { bankCents: 612, receipts: [Object.assign({}, F.light, { refundInfo: { refundCount: 1, refundAmount: '€ 6,12' } })] };
// an order over 150 euros: no VAT on the receipt, customs duty and a handling fee
const bigDraft = {
  bankCents: 19225,
  receipts: [{
    orderId: '1000000000050001',
    orderTime: 'Nov 20, 2026',
    itemsTotal: '€ 182,40',
    totalReceivableTaxAmount: '€ 9,85',
    totalDutyAmount: '€ 6,35',
    totalHandlingFeeAmount: '€ 3,50',
    orderTotal: '€ 192,25',
    paymentInfo: { methodName: 'Card', cardNo: '************0000', paymentAmount: '192.25', paymentAmountStr: 'EUR 192.25', paymentDate: 'Nov 20, 2026' },
    subOrders: [{ amount: '€ 182,40', itemCount: 1, itemTitle: 'Angle grinder', sellerName: 'Example Tools Store' }],
  }],
};

test('titles: "Invoice" by default, the neutral titles by choice, an own title stays', () => {
  const titles = (title, lang) => build(refundDraft, { docType: 'all', title, lang }).map((d) => [d.title, d.style]);
  assert.deepEqual(titles('Invoice', 'sk'), [['Faktúra', 'invoice'], ['Dobropis', 'invoice']]);
  assert.deepEqual(titles(D.SUMMARY_TITLE, 'sk'), [['Súhrnný doklad o nákupe', 'summary'], ['Doklad o vrátení platby', 'summary']]);
  assert.deepEqual(titles('Purchase summary', 'en'), [['Purchase summary', 'summary'], ['Refund summary', 'summary']]);
  assert.deepEqual(titles('Nákupný doklad', 'sk'), [['Nákupný doklad', ''], ['Nákupný doklad', '']]);
  // the titles of older versions and of any language follow the invoice language
  for (const old of ['Gutschrift', 'Faktura', 'Счёт', 'Súhrnný doklad o nákupe']) assert.ok(D.isDefaultTitle(old), old);
  assert.equal(D.titleStyle('Gutschrift'), 'invoice');
  assert.equal(D.titleStyle('Refund summary'), 'summary');
  // corrected titles
  assert.equal(I.tIn('de', 'doc.creditNote'), 'Rechnungskorrektur');
  assert.equal(I.tIn('hu', 'doc.creditNote'), 'Módosító számla');
  assert.equal(I.tIn('ru', 'doc.invoice'), 'Сводный документ об оплате заказов');
  // a credit note with a neutral title is named so in the file name
  const [, credit] = build(refundDraft, { docType: 'all', title: D.SUMMARY_TITLE, lang: 'sk' });
  assert.ok(D.fileTitle(credit, 'sk').includes('AliExpress Doklad o vrátení platby -6.12 EUR'));
});

test('tax point: the day of payment when AliExpress collected the VAT', () => {
  const [d] = build(F.demoDraft);
  assert.equal(d.taxPoint, true);
  assert.equal(d.paymentDate, '2026-08-16');
  assert.equal(I.tIn('sk', 'doc.taxPoint'), 'Dátum zdaniteľného plnenia (= deň platby)');
  // VAT included without its amount (EU warehouse), no VAT at all (an order over 150 euros)
  assert.equal(build({ receipts: [F.euWarehouse] })[0].taxPoint, false);
  assert.equal(build(bigDraft)[0].taxPoint, false);
});

test('credit note: the invoice it belongs to and the VAT paid back; the exports stay as they were', () => {
  const [invoice, credit] = build(refundDraft, { docType: 'all', lang: 'sk' });
  assert.equal(credit.invoiceNumber, invoice.number);
  assert.equal(spaces(credit.reference), `k faktúre č. ${invoice.number} zo dňa 9. 8. 2026`);
  assert.equal(credit.refundVatRate, 23);
  assert.equal(credit.refundVatCents, -114);
  assert.equal(credit.totalCents, -612);
  assert.equal(credit.vatCents, null); // ISDOC and CSV unchanged
  assert.equal(spaces(I.tIn('sk', 'doc.vatOf', { rate: D.percentText('sk', 23) })), 'z toho DPH 23 % (vybral AliExpress)');
  // the neutral title refers to a document; a number typed for the invoice is used
  const [, neutral] = build(refundDraft, { docType: 'all', lang: 'sk', title: D.SUMMARY_TITLE, numbers: { 'invoice:0': 'FA-7' } });
  assert.equal(spaces(neutral.reference), 'k dokladu č. FA-7 zo dňa 9. 8. 2026');
  // refunded orders with different VAT rates: no VAT on the credit note
  const two = { receipts: [refundDraft.receipts[0], Object.assign({}, F.garden, { includedTaxDisplay: '€ 0,80', refundInfo: { refundCount: 1, refundAmount: '€ 8,47' } })] };
  const [mixed] = build(two, { docType: 'credit' });
  assert.equal(mixed.refundVatCents, null);
});

test('unit price without VAT: a column of its own with one VAT rate', () => {
  const [d] = build(F.demoDraft, { show: { net: true } });
  assert.equal(d.netColumn, true);
  const item = d.orders[0].lines[0];
  assert.equal(item.netUnitCents, (816 * 100) / 123);
  assert.equal(build(F.demoDraft)[0].netColumn, false);
  assert.equal(build({ receipts: [F.euWarehouse] }, { show: { net: true } })[0].netColumn, false);
});

test('own number series: next numbers in page order, a document made before keeps its number', () => {
  const series = { numbering: 'series', seriesFormat: 'YYYY/NNNN' };
  const [invoice, credit] = build(refundDraft, { docType: 'all', series: { next: { 2026: 15 }, made: {} } }, series);
  assert.equal(invoice.number, '2026/0015');
  assert.deepEqual(invoice.series, { key: '2026', seq: 15 });
  assert.equal(credit.number, '2026/0016');
  assert.equal(credit.invoiceNumber, '2026/0015');
  // the invoice was made before: it keeps its number, the credit note takes the next one
  const made = A.invoicedIndex(A.markInvoiced({}, [{ type: 'invoice', orderIds: ['1000000000030002'], number: '2026/0003' }], '2026-08-09')).byKey;
  const again = build(refundDraft, { docType: 'all', series: { next: { 2026: 15 }, made } }, series);
  assert.deepEqual(again.map((d) => d.number), ['2026/0003', '2026/0015']);
  assert.equal(again[0].series, null);
  // a typed number wins; a format without the year has one series for all years
  assert.equal(build(F.demoDraft, { numbers: { 'invoice:0': 'X-1' }, series: { next: {}, made: {} } }, series)[0].number, 'X-1');
  assert.equal(build(F.demoDraft, { series: { next: { '': 7 }, made: {} } }, { numbering: 'series', seriesFormat: 'FA-NNNNN' })[0].number, 'FA-00007');
  // automatic numbers when the series is off
  assert.equal(build(F.demoDraft, { series: { next: { 2026: 15 }, made: {} } })[0].number, 'AE-20260816-3770');
});

test('series formats: the year, the number padded to its length, an N inside a word stays', () => {
  assert.equal(D.seriesNumber('YYYY/NNNN', 2026, 7), '2026/0007');
  assert.equal(D.seriesNumber('INV-YY-NNN', 2026, 12), 'INV-26-012');
  assert.equal(D.seriesNumber('INV-YYYY', 2026, 3), 'INV-2026-0003');
  assert.equal(D.seriesNumber('', 2026, 12345), '2026/12345');
  assert.equal(D.yearlySeries('FA-NNNN'), false);
  assert.equal(D.yearlySeries('YY-NNNN'), true);
});

test('amounts in the currency of the company’s country at the last ECB rate before the payment', () => {
  const rates = { CZK: { '2026-08-16': [24.205, '2026-08-14'] } };
  const [d] = build(F.demoDraft, { profileId: 'cz', rates });
  assert.equal(d.country, 'CZ');
  assert.deepEqual(d.local, { currency: 'CZK', from: 'EUR', rate: 24.205, rateDate: '2026-08-14', totalCents: 91253, vatCents: 17040, baseCents: 74213 });
  assert.deepEqual(D.rateSides('sk', 24.205, 'EUR', 'CZK'), { from: '1 EUR', to: '24,205 CZK' });
  // not downloaded yet: the invoice page asks for it
  const [need] = build(F.demoDraft, { profileId: 'cz', rates: {} });
  assert.equal(need.local, null);
  assert.deepEqual(need.localNeed, { from: 'EUR', to: 'CZK', date: '2026-08-16' });
  // switched off, the company's own currency, a currency without an ECB rate
  assert.equal(build(F.demoDraft, { profileId: 'cz', rates }, { localCurrency: false })[0].localNeed, null);
  const [own] = build(F.demoDraft, { rates });
  assert.equal(own.local, null);
  assert.equal(own.localNeed, null);
  assert.equal(build(F.demoDraft, { profileId: 'ru', rates })[0].localNone, 'RUB');
  // a credit note: the refund at the rate of the payment it gives back
  const [credit] = build(refundDraft, { profileId: 'cz', docType: 'credit', rates: { CZK: { '2026-08-09': [24.1, '2026-08-07'] } } });
  assert.deepEqual([credit.local.totalCents, credit.local.vatCents], [-14749, -2747]);
  assert.deepEqual(D.rateSides('en', 0.0006, 'KRW', 'EUR'), { from: '100 KRW', to: '0.06 EUR' });
});

test('supplier by the company’s country, the import VAT note and the signature block', () => {
  const supplier = (profileId, lang) => build(F.demoDraft, { profileId, lang })[0].supplier;
  assert.equal(supplier('sk', 'en')[0], 'Alibaba.com Singapore E-Commerce Private Limited');
  assert.equal(supplier('ru', 'en')[0], 'AliExpress CIS Holding Pte. Ltd.');
  assert.equal(supplier('kr', 'sk')[0], 'AliExpress Korea Holding (Singapore) Pte. Ltd.');
  assert.equal(supplier('kr', 'sk')[3], 'Registračné číslo: 202438961G');
  // a supplier text of the user's own stays for every country
  assert.equal(build(F.demoDraft, { profileId: 'ru' }, { supplier: 'Own supplier' })[0].supplier[0], 'Own supplier');
  // customs duty and the handling fee on lines of their own, and the note about the import VAT
  const [big] = build(bigDraft, { lang: 'sk' });
  assert.deepEqual(big.orders[0].lines.map((l) => l.text), ['Angle grinder', 'Clo', 'Manipulačný poplatok']);
  assert.equal(big.importNote, true);
  assert.equal(build(bigDraft, { euWarehouse: true })[0].importNote, false);
  assert.equal(build(F.demoDraft)[0].importNote, false);
  // signatures with the names from the settings
  const signs = { signMadeBy: ' Jana Nováková ', signApprovedBy: 'Peter Horváth', signPosting: '501 / 321' };
  assert.deepEqual(build(F.demoDraft, { show: { sign: true } }, signs)[0].sign, { madeBy: 'Jana Nováková', approvedBy: 'Peter Horváth', posting: '501 / 321' });
  assert.equal(build(F.demoDraft, {}, signs)[0].sign, null);
});
