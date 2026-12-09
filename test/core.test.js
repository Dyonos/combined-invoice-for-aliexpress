'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../src/core.js');
const F = require('./fixtures/receipts.js');

const sum = (lines) => lines.reduce((a, l) => a + l.lineCents, 0);

test('parseMoney: AliExpress and bank statement formats', () => {
  const cases = [
    ['€ 33,30', 3330, 'EUR'],
    ['-€ 1,99', -199, 'EUR'],
    ['−€1.55', -155, 'EUR'],
    ['EUR 34.53', 3453, 'EUR'],
    ['Total:€22.39', 2239, 'EUR'],
    ['€3.74   x5', 374, 'EUR'],
    ['1 234,56 €', 123456, 'EUR'],
    ['€1,234.56', 123456, 'EUR'],
    ['US $12.30', 1230, 'USD'],
    ['37,7', 3770, null],
    ['37.70', 3770, null],
    ['100', 10000, null],
    ['1.234', 123400, null],
  ];
  for (const [input, cents, currency] of cases) {
    assert.deepEqual(A.parseMoney(input), { cents, currency }, input);
  }
  assert.equal(A.parseMoney('Free shipping'), null);
  assert.equal(A.parseMoney(''), null);
  assert.deepEqual(A.parseMoney(34.53), { cents: 3453, currency: null });
});

test('formatMoney and formatUnit: Slovak format', () => {
  assert.equal(A.formatMoney(123456), '1 234,56 €');
  assert.equal(A.formatMoney(-155), '-1,55 €');
  assert.equal(A.formatMoney(5, 'USD'), '0,05 USD');
  assert.equal(A.formatUnit(1229, 3), '4,0967 €');
  assert.equal(A.formatUnit(1014, 3), '3,38 €');
});

test('parseDate a formatDate', () => {
  assert.equal(A.parseDate('Sep 27, 2026'), '2026-09-27');
  assert.equal(A.parseDate('Date: Oct 20, 2026'), '2026-10-20');
  assert.equal(A.parseDate('27 Sep 2026'), '2026-09-27');
  assert.equal(A.parseDate('2026-08-16'), '2026-08-16');
  assert.equal(A.parseDate('16. 8. 2026'), '2026-08-16');
  assert.equal(A.parseDate('nothing'), null);
  assert.equal(A.formatDate('2026-08-16'), '16. 8. 2026');
  assert.equal(A.addDays('2026-08-16', -3), '2026-08-13');
  assert.equal(A.addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(A.addDays('2026-10-25', -1), '2026-10-24');
});

test('payment €37.70: three orders match the receipts and the bank to the cent', () => {
  const orders = F.payment3770.map((r) => A.normalizeReceipt(r));
  const expected = { '1000000000010001': 1229, '1000000000010002': 1121, '1000000000010003': 1420 };
  for (const o of orders) {
    assert.equal(o.totalCents, expected[o.orderId]);
    assert.equal(o.residualCents, 0, 'receipt lines add up to the order total');
    assert.equal(o.itemsDiffCents, 0);
    assert.deepEqual(o.warnings, []);
  }
  const first = orders.find((o) => o.orderId === '1000000000010001');
  assert.deepEqual(first.charges.map((c) => [c.key, c.cents]), [
    ['shippingFee', 199],
    ['totalDiscountAmount', -155],
    ['totalReceivableTaxAmount', 369],
  ]);
  const inv = A.combine(orders, { bankCents: 3770, mode: 'detail' });
  assert.equal(inv.totalCents, 3770);
  assert.equal(inv.paidCents, 3770);
  assert.equal(inv.bankDiffCents, 0);
  assert.equal(inv.includedTaxCents, 230 + 209 + 265);
  assert.equal(inv.vatRate, 23);
  assert.deepEqual(inv.warnings, []);
  for (const o of inv.orders) assert.equal(sum(o.lines), o.totalCents);
  // spread into item prices: the items alone add up to the order total
  const alloc = A.combine(orders, { bankCents: 3770, mode: 'allocated' });
  for (const o of alloc.orders) {
    assert.ok(o.lines.every((l) => l.kind === 'item'));
    assert.equal(sum(o.lines), o.totalCents);
  }
  const strips = alloc.orders.find((o) => o.orderId === '1000000000010003').lines[0];
  assert.equal(strips.qty, 3);
  assert.equal(strips.lineCents, 1420);
  // the bank amount reveals a wrong selection
  const two = A.combine(orders.slice(0, 2), { bankCents: 3770 });
  assert.equal(two.bankDiffCents, 3770 - two.paidCents);
  assert.notEqual(two.bankDiffCents, 0);
});

test('discount on import charges: the sub-line is not counted twice', () => {
  const o = A.normalizeReceipt(F.subsidy);
  assert.equal(o.totalCents, 3453);
  assert.equal(o.residualCents, 0);
  const subsidy = o.charges.find((c) => c.key === 'totalSubsidyTaxAmount');
  assert.equal(subsidy.cents, -199);
  assert.deepEqual(subsidy.children.map((c) => [c.key, c.cents]), [['mergeTaxDiscountAmount', -199]]);
  assert.equal(o.charges.find((c) => c.key === 'shippingFee'), undefined, 'zero shipping is not listed');
  const lines = A.orderLines(o, 'detail');
  assert.equal(sum(lines), 3453);
  assert.equal(o.includedTaxCents, 646);
  assert.equal(A.vatRate(o.totalCents, o.includedTaxCents), 23);
});

test('€0.01 shipping that AliExpress left out of the total is not on the invoice', () => {
  const o = A.normalizeReceipt(F.pennyShipping);
  assert.equal(o.totalCents, 2239);
  assert.equal(o.residualCents, 0);
  assert.equal(o.charges.find((c) => c.key === 'shippingFee'), undefined);
  assert.equal(o.notes.length, 1);
  assert.deepEqual(o.warnings, []);
  assert.equal(A.orderLines(o, 'detail').reduce((a, l) => a + l.lineCents, 0), 2239);

  // January 2026: the receipt listed -€0.09 shipping that the order total did not include either
  const jan = A.normalizeReceipt({
    orderId: 'jan02-a', orderTime: 'Jan 2, 2026', includeTax: 'true', includedTaxDisplay: '€ 4,96',
    itemsTotal: '€ 26,52', shippingFee: '-€ 0,09', orderTotal: '€ 26,52',
    paymentInfo: { paymentAmount: '26.52', paymentDate: 'Jan 2, 2026' },
    subOrders: [{ amount: '€ 13,26', itemCount: 2, itemTitle: 'Fan Motor' }],
  });
  assert.equal(jan.residualCents, 0);
  assert.deepEqual(jan.charges, []);

  // real shipping is not dropped this way, the difference stays visible
  const big = A.normalizeReceipt(Object.assign({}, F.pennyShipping, { shippingFee: '€ 2,50', orderTotal: '€ 22,39' }));
  assert.equal(big.charges.find((c) => c.key === 'shippingFee').cents, 250);
  assert.equal(big.residualCents, -250);
  assert.equal(big.warnings.length, 1);
});

test('EU warehouse: VAT included without an amount, no import charges', () => {
  const o = A.normalizeReceipt(F.euWarehouse);
  assert.equal(o.residualCents, 0);
  assert.equal(o.includedTaxCents, null);
  assert.equal(o.vatIncluded, true);
  const inv = A.combine([o, A.normalizeReceipt(F.subsidy)], {});
  assert.equal(inv.vatIncludedAll, true);
  assert.equal(inv.includedTaxComplete, false);
});

test('a price adjustment with the opposite sign is flipped so that the sum matches', () => {
  const o = A.normalizeReceipt({
    orderId: '1', orderTime: 'Oct 1, 2026', itemsTotal: '€ 10,00', adjustPriceAmount: '€ 0,50',
    shippingFee: '€ 1,00', orderTotal: '€ 10,50', paymentInfo: { paymentAmount: '10.50', paymentDate: 'Oct 1, 2026' },
    subOrders: [{ amount: '€ 10,00', itemCount: 1, itemTitle: 'X' }],
  });
  assert.equal(o.residualCents, 0);
  assert.equal(o.charges.find((c) => c.key === 'adjustPriceAmount').cents, -50);
  assert.equal(o.notes.length, 1);
});

test('an unexplained difference becomes its own line with a warning', () => {
  const o = A.normalizeReceipt({
    orderId: '2', orderTime: 'Oct 1, 2026', itemsTotal: '€ 10,00', shippingFee: '€ 1,00', orderTotal: '€ 11,40',
    paymentInfo: { paymentAmount: '11.40' }, subOrders: [{ amount: '€ 10,00', itemCount: 1, itemTitle: 'X' }],
  });
  assert.equal(o.residualCents, 40);
  assert.equal(o.warnings.length, 1);
  const lines = A.orderLines(o, 'detail');
  assert.equal(lines[lines.length - 1].kind, 'diff');
  assert.equal(sum(lines), 1140);
});

test('AliExpress credit: the card pays less than the order total', () => {
  const o = A.normalizeReceipt({
    orderId: '3', orderTime: 'Oct 2, 2026', itemsTotal: '€ 12,00', orderTotal: '€ 12,00',
    paymentInfo: { paymentAmount: '10.00', bonusAmount: '2.00', bonusAmountStr: '€ 2,00', paymentDate: 'Oct 2, 2026' },
    subOrders: [{ amount: '€ 6,00', itemCount: 2, itemTitle: 'Y' }],
  });
  assert.equal(o.bonusCents, 200);
  assert.equal(o.paidCents, 1000);
  const inv = A.combine([o], { bankCents: 1000 });
  assert.equal(inv.totalCents, 1200);
  assert.equal(inv.bankDiffCents, 0);
});

test('a refund is a warning, the order total does not change', () => {
  const o = A.normalizeReceipt(Object.assign({}, F.subsidy, { refundInfo: { refundCount: 1, refundAmount: '€ 16,65' } }));
  assert.equal(o.totalCents, 3453);
  assert.deepEqual(o.refund, { count: 1, cents: 1665 });
  assert.equal(o.warnings.length, 1);
});

test('allocation: several items, sum exact to the cent', () => {
  const o = A.normalizeReceipt({
    orderId: '4', orderTime: 'Oct 3, 2026', itemsTotal: '€ 10,01', shippingFee: '€ 1,99', totalDiscountAmount: '€ 0,50',
    totalReceivableTaxAmount: '€ 3,69', orderTotal: '€ 15,19', paymentInfo: { paymentAmount: '15.19' },
    subOrders: [
      { amount: '€ 5,00', itemCount: 1, itemTitle: 'A' },
      { amount: '€ 2,50', itemCount: 2, itemTitle: 'B' },
      { amount: '€ 0,01', itemCount: 1, itemTitle: 'C' },
    ],
  });
  assert.equal(o.residualCents, 0);
  const lines = A.orderLines(o, 'allocated');
  assert.equal(sum(lines), 1519);
  assert.deepEqual(lines.map((l) => l.lineCents), [759, 759, 1]);
  assert.deepEqual(A.allocate(-7, [1, 1, 1]), [-2, -2, -3]);
  assert.deepEqual(A.allocate(10, [0, 0]), [5, 5]);
  assert.equal(A.allocate(518, [500, 500, 1]).reduce((a, x) => a + x, 0), 518);
});

test('search by bank amount: prefers orders from one day', () => {
  const r1 = A.findOrdersForAmount(F.orderList, 3770);
  assert.deepEqual(r1.ids.slice().sort(), ['aug16-a', 'aug16-b', 'aug16-c']);
  assert.equal(r1.date, '2026-08-16');
  assert.equal(r1.sameDay, true);
  assert.equal(r1.ambiguous, false);

  const r2 = A.findOrdersForAmount(F.orderList, 6980);
  assert.deepEqual(r2.ids.slice().sort(), ['okt19-a', 'okt19-b', 'okt19-c']);

  const r3 = A.findOrdersForAmount(F.orderList, 3453 + 655 + 2735 + 7106 + 4115);
  assert.equal(r3.ids.length, 5);
  assert.equal(r3.date, '2026-09-27');

  assert.equal(A.findOrdersForAmount(F.orderList, 1), null);

  // the same amount twice on one day = ambiguous
  const twin = [{ id: 'a', cents: 500, date: '2026-01-01' }, { id: 'b', cents: 500, date: '2026-01-01' }];
  assert.equal(A.findOrdersForAmount(twin, 500).ambiguous, true);

  // across days only if one day does not work
  const cross = A.findOrdersForAmount(F.orderList, 2239 + 1229);
  assert.equal(cross.sameDay, false);
  // the panel searches within one day only
  assert.equal(A.findOrdersForAmount(F.orderList, 2239 + 1229, { sameDayOnly: true }), null);
  assert.deepEqual(A.findOrdersForAmount(F.orderList, 3770, { sameDayOnly: true }).ids.slice().sort(), ['aug16-a', 'aug16-b', 'aug16-c']);
});

test('parseMoney: Romanian lei', () => {
  assert.deepEqual(A.parseMoney('123,45 lei'), { cents: 12345, currency: 'RON' });
  assert.deepEqual(A.parseMoney('RON 9.99'), { cents: 999, currency: 'RON' });
});

test('parsePayments: payments pasted from a bank statement', () => {
  const p = A.parsePayments([
    '37,70 18.08.2026',
    '2026-09-09;-149.73 EUR',
    '',
    '18. 8. 2026 1 234,56 €',
    'Card payment 4234****1234 ALIEXPRESS 22,39 EUR 2026. 10. 20.',
    'no amount here',
    '08/18/2026 12.29',
    'Aug 16, 2026 6.12',
    '-12,29 18-08-2026',
  ].join('\n'));
  assert.deepEqual(p.map((x) => [x.cents, x.date]), [
    [3770, '2026-08-18'], [14973, '2026-09-09'], [123456, '2026-08-18'], [2239, '2026-10-20'],
    [null, null], [1229, '2026-08-18'], [612, '2026-08-16'], [1229, '2026-08-18'],
  ]);
  assert.equal(p[1].currency, 'EUR');
});

test('parseMoney: other currencies by sign or by ISO code next to the amount', () => {
  const cases = [
    ['₪ 123.45', 12345, 'ILS'],
    ['ILS 123.45', 12345, 'ILS'],
    ['12,30 TRY', 1230, 'TRY'],
    ['₺12,30', 1230, 'TRY'],
    ['C$ 12.34', 1234, 'CAD'],
    ['CA$12.34', 1234, 'CAD'],
    ['A$ 12.34', 1234, 'AUD'],
    ['R$ 10,50', 1050, 'BRL'],
    ['MXN$ 1,234.56', 123456, 'MXN'],
    ['US$12.30', 1230, 'USD'],
    ['$12.30', 1230, 'USD'],
    ['¥1,234', 123400, 'JPY'],
    ['₩12,000', 1200000, 'KRW'],
    ['1 234,56 руб.', 123456, 'RUB'],
    ['₴ 99,90', 9990, 'UAH'],
    ['PAYMENT 12.30', 1230, null],
    ['TOTAL: 12.30', 1230, null],
  ];
  for (const [input, cents, currency] of cases) assert.deepEqual(A.parseMoney(input), { cents, currency }, input);
});

test('receipt with a bare "$": the ISO code of the payment decides when it is the same amount', () => {
  const dollars = (r) => JSON.parse(JSON.stringify(r, (k, v) =>
    (typeof v === 'string' && v.startsWith('€ ') ? '$' + v.slice(2).replace(',', '.') : v)));
  const mx = dollars(F.payment3770[0]);
  mx.paymentInfo.paymentAmountStr = 'MXN 12.29';
  const o = A.normalizeReceipt(mx);
  assert.equal(o.currency, 'MXN');
  assert.equal(o.totalCents, 1229);
  const other = dollars(F.payment3770[0]);
  other.paymentInfo.paymentAmountStr = 'EUR 11.80';
  assert.equal(A.normalizeReceipt(other).currency, 'USD');
  const ils = JSON.parse(JSON.stringify(F.payment3770[0]).replace(/€ /g, '₪ '));
  ils.paymentInfo.paymentAmountStr = 'ILS 12.29';
  assert.equal(A.normalizeReceipt(ils).currency, 'ILS');
});

test('ratingStore: the store by the update URL in the manifest', () => {
  const id = 'ajnecbhkoohhidmgjphfdgeahjhmhfab';
  assert.deepEqual(A.ratingStore('https://clients2.google.com/service/update2/crx', id),
    { store: 'chrome', url: `https://chromewebstore.google.com/detail/${id}/reviews` });
  assert.deepEqual(A.ratingStore('https://edge.microsoft.com/extensionwebstorebase/v1/crx', id),
    { store: 'edge', url: `https://microsoftedge.microsoft.com/addons/detail/${id}` });
  assert.equal(A.ratingStore(undefined, id), null); // loaded unpacked
  assert.equal(A.ratingStore('https://example.com/updates.xml', id), null);
  assert.equal(A.ratingStore('https://clients2.google.com/service/update2/crx', ''), null);
});

test('ratingStore: Firefox Add-ons by the add-on ID and the installation type', () => {
  const gecko = 'combined-invoice-for-aliexpress@dyonos';
  assert.deepEqual(A.ratingStore(undefined, gecko, 'normal'),
    { store: 'firefox', url: `https://addons.mozilla.org/firefox/addon/${gecko}/` });
  assert.equal(A.ratingStore(undefined, gecko, 'development'), null); // temporary add-on from about:debugging
  assert.equal(A.ratingStore(undefined, gecko), null);
  assert.equal(A.ratingStore(undefined, 'ajnecbhkoohhidmgjphfdgeahjhmhfab', 'normal'), null); // Chrome, no store
  assert.equal(A.ratingStore('https://clients2.google.com/service/update2/crx', gecko, 'normal'), null);
  assert.equal(A.ratingStore(undefined, 'bad id/with slash@x', 'normal'), null);
});

test('payments of a month: the orders of one checkout on one day are one payment', () => {
  const orders = F.monthReceipts.map((r) => A.normalizeReceipt(r))
    .filter((o) => o.paidDate >= '2026-11-01' && o.paidDate <= '2026-11-30')
    .map((o) => ({ id: o.orderId, date: o.paidDate, cents: o.paidCents }));
  const groups = A.groupPayments(orders);
  assert.deepEqual(groups.map((g) => [g.date, g.orders.length, g.orders.reduce((a, o) => a + o.cents, 0)]), [
    ['2026-11-03', 3, 6663], ['2026-11-05', 1, 1386], ['2026-11-12', 2, 5166], ['2026-11-21', 2, 3770],
    ['2026-11-30', 4, 12040], ['2026-11-30', 1, 999],
  ]);
  // an order missing in the middle of a checkout breaks the chain
  const without = A.groupPayments(orders.filter((o) => o.id !== '8000000000120007'));
  assert.deepEqual(without.filter((g) => g.date === '2026-11-03').map((g) => g.orders.map((o) => o.id)),
    [['8000000000100007'], ['8000000000140007']]);
  // the order of the list does not matter, and the same order twice counts once
  assert.deepEqual(A.groupPayments(orders.concat(orders).reverse()).map((g) => g.orders.length), [3, 1, 2, 2, 4, 1]);
  assert.deepEqual(groups[0].orders.map((o) => o.id), ['8000000000100007', '8000000000120007', '8000000000140007']);
  // one invoice per day or per order
  assert.deepEqual(A.groupPayments(orders, 'day').map((g) => g.orders.length), [3, 1, 2, 2, 5]);
  assert.equal(A.groupPayments(orders, 'order').length, 13);
  // numbers of different length, and made-up IDs that are not numbers: each a payment of its own
  assert.equal(A.groupPayments([{ id: '980007', date: '2026-11-01' }, { id: '1000007', date: '2026-11-01' }]).length, 1);
  assert.equal(A.groupPayments([{ id: 'a', date: '2026-11-01' }, { id: 'b', date: '2026-11-01' }]).length, 2);
  assert.deepEqual(A.groupPayments([]), []);
});

test('bank statement: a payment pairs with its amount posted 0-3 days later, a refund after its payment', () => {
  const lines = A.parsePayments(F.monthStatement);
  const payments = [
    { cents: 6663, date: '2026-11-03' }, { cents: 1386, date: '2026-11-05' }, { cents: 5166, date: '2026-11-12' },
    { cents: 3770, date: '2026-11-21' }, { cents: 12040, date: '2026-11-30' }, { cents: 999, date: '2026-11-30' },
  ];
  const m = A.matchStatement(lines, payments, [{ cents: 816, date: '2026-11-12' }]);
  // 21 Nov posted on 22 Nov, 30 Nov posted on 1 Dec in the next month; 12 Nov is not on the statement
  assert.deepEqual(m.payments.map((j) => (j < 0 ? null : lines[j].date)),
    ['2026-11-03', '2026-11-05', null, '2026-11-22', '2026-12-01', '2026-11-30']);
  assert.deepEqual(m.refunds.map((j) => lines[j].date), ['2026-11-18']);
  assert.deepEqual(m.unused, []);

  const at = (text, list, refunds) => {
    const l = A.parsePayments(text);
    const r = A.matchStatement(l, list, refunds);
    return { pay: r.payments.map((j) => (j < 0 ? null : l[j].line)), back: r.refunds.map((j) => (j < 0 ? null : l[j].line)), unused: r.unused.map((j) => l[j].line) };
  };
  // 4 days later or a day before is another payment
  assert.deepEqual(at('10,00 05.11.2026\n10,00 31.10.2026', [{ cents: 1000, date: '2026-11-01' }]).pay, [null]);
  assert.deepEqual(at('10,00 04.11.2026', [{ cents: 1000, date: '2026-11-01' }]).pay, ['10,00 04.11.2026']);
  // the same amount twice: every payment gets a line of its own
  assert.deepEqual(at('5,00 03.11.2026\n5,00 06.11.2026', [{ cents: 500, date: '2026-11-01' }, { cents: 500, date: '2026-11-03' }]).pay,
    ['5,00 03.11.2026', '5,00 06.11.2026']);
  // a refund does not take the line of a payment, and not a line from before its payment
  const both = at('8,16 12.11.2026\n8,16 18.11.2026', [{ cents: 816, date: '2026-11-12' }], [{ cents: 816, date: '2026-11-12' }]);
  assert.deepEqual([both.pay, both.back], [['8,16 12.11.2026'], ['8,16 18.11.2026']]);
  assert.deepEqual(at('8,16 10.11.2026', [], [{ cents: 816, date: '2026-11-12' }]).back, [null]);
  // another currency does not pair; the lines left over are listed
  const usd = at('37,70 USD 22.11.2026\nno amount', [{ cents: 3770, date: '2026-11-21', currency: 'EUR' }]);
  assert.deepEqual([usd.pay, usd.unused], [[null], ['37,70 USD 22.11.2026']]);
  // a line without a date pairs by the amount, after the lines with a date
  assert.deepEqual(at('12,34\n12,34 03.11.2026', [{ cents: 1234, date: '2026-11-02' }]).pay, ['12,34 03.11.2026']);
  assert.deepEqual(at('12,34', [{ cents: 1234, date: '2026-11-02' }]).pay, ['12,34']);
  assert.equal(A.daysBetween('2026-11-30', '2026-12-01'), 1);
  assert.equal(A.daysBetween('2026-03-29', '2026-03-28'), -1);
});

test('documents made before: by their orders, kept for about 18 months', () => {
  const made = A.markInvoiced(null, [
    { type: 'invoice', orderIds: ['8000000000120007', '8000000000100007'], number: 'AE-20261103-6663' },
    { type: 'credit', orderIds: ['8000000000320007'], number: 'AE-CN-20261118-816' },
    { type: 'invoice', orderIds: [], number: 'nothing' },
  ], '2026-12-03');
  assert.deepEqual(made, {
    'invoice:8000000000100007,8000000000120007': { n: 'AE-20261103-6663', d: '2026-12-03' },
    'credit:8000000000320007': { n: 'AE-CN-20261118-816', d: '2026-12-03' },
  });
  const index = A.invoicedIndex(made);
  // the same orders in any order; some of them only; a credit note is not an invoice
  assert.deepEqual(A.invoicedState(index, 'invoice', ['8000000000120007', '8000000000100007']), { number: 'AE-20261103-6663', date: '2026-12-03' });
  assert.deepEqual(A.invoicedState(index, 'invoice', ['8000000000100007', '8000000000140007']), { partly: true });
  assert.equal(A.invoicedState(index, 'invoice', ['8000000000320007']), null);
  assert.deepEqual(A.invoicedState(index, 'credit', ['8000000000320007']), { number: 'AE-CN-20261118-816', date: '2026-12-03' });
  assert.equal(A.invoicedState(index, 'credit', []), null);
  // made again: the newer number and day; records older than 548 days and damaged ones go away
  const later = A.markInvoiced(Object.assign({}, made, {
    'invoice:1': { n: 'old', d: '2025-06-14' },
    'invoice:2': { n: 'kept', d: '2025-06-15' },
    'invoice:3': 'broken',
    'other:4': { n: 'x', d: '2026-12-01' },
  }), [{ type: 'credit', orderIds: ['8000000000320007'], number: 'CN-2' }], '2026-12-15');
  assert.deepEqual(Object.keys(later).sort(), ['credit:8000000000320007', 'invoice:2', 'invoice:8000000000100007,8000000000120007']);
  assert.deepEqual(later['credit:8000000000320007'], { n: 'CN-2', d: '2026-12-15' });
  assert.equal(A.invoicedKey('invoice', ['2', '10', '2']), 'invoice:10,2');
});

test('documents made from a settings backup: added, but a document the browser knows keeps its record', () => {
  const browser = { 'invoice:1': { n: '2026/0014', d: '2026-12-01' } };
  const backup = {
    'invoice:1': { n: '2026/0009', d: '2026-11-02' },
    'credit:2': { n: 'AE-CN-20261120-125', d: '2026-11-20' },
    'invoice:3': { n: 'old', d: '2025-05-01' },
    'invoice:4': 'broken',
    'other:5': { n: 'x', d: '2026-11-20' },
  };
  assert.deepEqual(A.mergeInvoiced(browser, backup, '2026-12-07'), {
    'invoice:1': { n: '2026/0014', d: '2026-12-01' },
    'credit:2': { n: 'AE-CN-20261120-125', d: '2026-11-20' },
  });
  // a new installation has no list yet; a backup without a list changes nothing
  assert.deepEqual(Object.keys(A.mergeInvoiced(undefined, backup, '2026-12-07')).sort(), ['credit:2', 'invoice:1']);
  assert.deepEqual(A.mergeInvoiced(browser, {}, '2026-12-07'), browser);
});

test('customs duty and a handling fee in "Shipping and fees" get lines of their own', () => {
  const receipt = {
    orderId: 'nov20-a',
    orderTime: 'Nov 20, 2026',
    itemsTotal: '€ 182,40',
    totalReceivableTaxAmount: '€ 12,35',
    totalDutyAmount: '€ 6,35',
    totalHandlingFeeAmount: '€ 3,50',
    orderTotal: '€ 194,75',
    subOrders: [{ amount: '€ 182,40', itemCount: 1, itemTitle: 'Angle grinder', sellerName: 'Example Tools Store' }],
  };
  const o = A.normalizeReceipt(receipt);
  // the rest of the fees stays on the "Shipping and fees" line
  assert.deepEqual(o.charges.map((c) => [c.key, c.label, c.cents]), [
    ['totalReceivableTaxAmount', 'Shipping and fees', 250],
    ['totalDutyAmount', 'Customs duty', 635],
    ['totalHandlingFeeAmount', 'Handling fee', 350],
  ]);
  assert.equal(o.residualCents, 0);
  // fees made only of the two: no "Shipping and fees" line left
  const only = A.normalizeReceipt(Object.assign({}, receipt, { totalReceivableTaxAmount: '€ 9,85', orderTotal: '€ 192,25' }));
  assert.deepEqual(only.charges.map((c) => c.key), ['totalDutyAmount', 'totalHandlingFeeAmount']);
  // parts larger than the fees (a receipt that does not add up): left as they are
  const odd = A.normalizeReceipt(Object.assign({}, receipt, { totalReceivableTaxAmount: '€ 5,00', orderTotal: '€ 187,40' }));
  assert.deepEqual(odd.charges.map((c) => [c.key, c.cents]), [['totalReceivableTaxAmount', 500]]);
});

test('profileFromAddress: a company from the delivery address of an order, without the phone number', () => {
  const address = {
    contactName: 'Jana Novak',
    address: 'Hlavna 12',
    postCode: '811 01',
    regionAddress: 'Bratislava, Bratislava, Slovakia (Slovak Republic)',
    countryCode: 'SK',
    fullPhoneNo: '+421 900 000 000',
  };
  assert.deepEqual(A.profileFromAddress(address, 'en'),
    { name: 'Jana Novak', street: 'Hlavna 12', city: '811 01 Bratislava', country: 'Slovakia' });
  // the country in the language of the invoice
  assert.equal(A.profileFromAddress(address, 'sk').country, 'Slovensko');
  // nothing of the result holds the phone number
  assert.ok(!JSON.stringify(A.profileFromAddress(address, 'en')).includes('900'));
  // the whole address in one line next to the street alone: the street stays
  assert.equal(A.profileFromAddress(Object.assign({}, address, {
    address: 'Hlavna 12, 811 01 Bratislava, Slovakia', detailAddress: 'Hlavna 12',
  }), 'en').street, 'Hlavna 12');
  // two lines of the street go together, a longer one with more detail wins
  assert.equal(A.profileFromAddress(Object.assign({}, address, { detailAddress2: 'Flat 4' }), 'en').street, 'Hlavna 12, Flat 4');
  assert.equal(A.profileFromAddress(Object.assign({}, address, { detailAddress: 'Hlavna 12 Flat 4' }), 'en').street, 'Hlavna 12 Flat 4');
  // a city with its district; the country from the text when there is no code
  assert.deepEqual(A.profileFromAddress({ contactName: 'Petr Svoboda', address: 'Dlouha 5', postCode: '602 00', regionAddress: 'Brno, Brno-mesto, Czech Republic' }, 'en'),
    { name: 'Petr Svoboda', street: 'Dlouha 5', city: '602 00 Brno, Brno-mesto', country: 'Czech Republic' });
  // a phone number or an e-mail address in a field is left out
  const odd = A.profileFromAddress({ contactName: '+421 900 000 000', address: 'Hlavna 12', detailAddress2: 'jana@mail' }, 'en');
  assert.deepEqual(odd, { name: '', street: 'Hlavna 12', city: '', country: '' });
  // no address at all
  assert.deepEqual(A.profileFromAddress(null, 'en'), { name: '', street: '', city: '', country: '' });
});
