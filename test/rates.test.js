'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/rates.js');

// ECB Data Portal CSV as it comes back (format=csvdata&detail=dataonly), shortened to the columns the code reads
const CSV = [
  'KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE',
  'EXR.D.CZK.EUR.SP00.A,D,CZK,EUR,SP00,A,2026-08-13,24.198',
  'EXR.D.CZK.EUR.SP00.A,D,CZK,EUR,SP00,A,2026-08-14,24.205',
  'EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2026-08-14,1.1012',
  'EXR.D.JPY.EUR.SP00.A,D,JPY,EUR,SP00,A,2026-08-14,162.5',
].join('\r\n');

test('the currency of the company’s country and the currencies the ECB has a rate for', () => {
  assert.equal(R.currencyOf('CZ'), 'CZK');
  assert.equal(R.currencyOf('sk'), 'EUR');
  assert.equal(R.currencyOf('BG'), 'EUR'); // the euro from 2026
  assert.equal(R.currencyOf('RU'), 'RUB');
  assert.equal(R.currencyOf(''), '');
  assert.equal(R.currencyOf('XX'), '');
  assert.ok(R.hasRate('CZK') && R.hasRate('EUR'));
  assert.ok(!R.hasRate('RUB') && !R.hasRate('UAH'));
});

test('the ECB CSV is read by its column names; the request names only currencies and days', () => {
  assert.deepEqual(R.parseCsv(CSV), {
    CZK: [['2026-08-13', 24.198], ['2026-08-14', 24.205]],
    USD: [['2026-08-14', 1.1012]],
    JPY: [['2026-08-14', 162.5]],
  });
  assert.deepEqual(R.parseCsv(''), {});
  assert.deepEqual(R.parseCsv('A,B\n1,2'), {});
  assert.equal(R.url(['CZK', 'USD'], '2026-08-06', '2026-08-15'),
    'https://data-api.ecb.europa.eu/service/data/EXR/D.CZK+USD.EUR.SP00.A?startPeriod=2026-08-06&endPeriod=2026-08-15&format=csvdata&detail=dataonly');
});

test('download: one request, the last rate before the day of payment, [0, ""] for a day without a rate', async () => {
  const urls = [];
  const fetchFn = async (u) => {
    urls.push(u);
    return { ok: true, status: 200, text: async () => CSV };
  };
  const fresh = await R.download([
    { from: 'EUR', to: 'CZK', date: '2026-08-16' }, // Sunday: the rate of Friday
    { from: 'USD', to: 'CZK', date: '2026-08-14' }, // the rate of the day itself is not "before" it
    { from: 'EUR', to: 'RUB', date: '2026-08-16' }, // no ECB rate: nothing asked
  ], fetchFn);
  assert.equal(urls.length, 1);
  assert.ok(urls[0].includes('D.CZK+USD.EUR.SP00.A?startPeriod=2026-08-04&endPeriod=2026-08-15'));
  assert.deepEqual(fresh, {
    CZK: { '2026-08-16': [24.205, '2026-08-14'], '2026-08-14': [24.198, '2026-08-13'] },
    USD: { '2026-08-14': [0, ''] },
  });
  // nothing to download
  assert.deepEqual(await R.download([{ from: 'EUR', to: 'RUB', date: '2026-08-16' }], () => assert.fail('no request')), {});
  // 404 = no data in those days; another error throws (the invoice page tries again later)
  assert.deepEqual(await R.download([{ from: 'EUR', to: 'CZK', date: '2026-08-16' }], async () => ({ ok: false, status: 404 })),
    { CZK: { '2026-08-16': [0, ''] } });
  await assert.rejects(R.download([{ from: 'EUR', to: 'CZK', date: '2026-08-16' }], async () => ({ ok: false, status: 503 })), /ECB 503/);
});

test('rates kept in the browser: lookup, rate between two currencies through the euro, merge', () => {
  const rates = R.merge({ CZK: { '2026-08-16': [24.205, '2026-08-14'] } }, {
    USD: { '2026-08-16': [1.1012, '2026-08-14'] },
    PLN: { '2026-08-16': [0, ''] },
  });
  assert.deepEqual(R.lookup(rates, 'EUR', '2026-08-16'), [1, '']);
  assert.deepEqual(R.lookup(rates, 'CZK', '2026-08-16'), [24.205, '2026-08-14']);
  assert.equal(R.lookup(rates, 'CZK', '2026-08-17'), undefined); // not downloaded yet
  assert.equal(R.lookup(rates, 'PLN', '2026-08-16'), null); // the ECB has none
  assert.deepEqual(R.rateBefore(rates, 'EUR', 'CZK', '2026-08-16'), { rate: 24.205, date: '2026-08-14' });
  const usd = R.rateBefore(rates, 'USD', 'CZK', '2026-08-16');
  assert.ok(Math.abs(usd.rate - 24.205 / 1.1012) < 1e-12);
  assert.equal(R.rateBefore(rates, 'EUR', 'CZK', '2026-08-17'), undefined);
  assert.equal(R.rateBefore(rates, 'EUR', 'PLN', '2026-08-16'), null);
  assert.equal(R.rateBefore(rates, 'EUR', 'RUB', '2026-08-16'), null);
});

test('convert: rounded half away from zero to the minor unit of the currency', () => {
  assert.equal(R.convert(3770, 24.205, 'CZK'), 91253); // 912.5285 CZK
  assert.equal(R.convert(-612, 24.205, 'CZK'), -14813); // -148.1346 CZK
  assert.equal(R.convert(3770, 162.5, 'JPY'), 612600); // 6126.25 yen -> 6126
  assert.equal(R.digitsOf('JPY'), 0);
  assert.equal(R.digitsOf('CZK'), 2);
});
