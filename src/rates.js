/*
 * Combined Invoice for AliExpress - the amounts of a document also in the currency of the customer's country, at the
 * euro reference exchange rates of the European Central Bank (ECB). A document needs a rate when its currency is not
 * the currency of the country of the company it is for; the invoice page then downloads the rates of the days it
 * needs from the ECB Data Portal (the request names only currencies and dates) and keeps them in the browser.
 * Runs in the extension and in the Node tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AliFaRates = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // countries with the euro (Bulgaria from 1 January 2026), also outside the EU
  const EURO = ['AT', 'BE', 'BG', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL',
    'PT', 'SI', 'SK', 'AD', 'MC', 'SM', 'VA', 'ME', 'XK'];
  // ISO 3166 country -> ISO 4217 currency
  const CURRENCY = Object.assign(Object.fromEntries(EURO.map((c) => [c, 'EUR'])), {
    CZ: 'CZK', DK: 'DKK', HU: 'HUF', PL: 'PLN', RO: 'RON', SE: 'SEK', GB: 'GBP', CH: 'CHF', LI: 'CHF', NO: 'NOK', IS: 'ISK',
    TR: 'TRY', JP: 'JPY', KR: 'KRW', US: 'USD', CA: 'CAD', AU: 'AUD', NZ: 'NZD', IL: 'ILS', CN: 'CNY', HK: 'HKD',
    SG: 'SGD', IN: 'INR', BR: 'BRL', MX: 'MXN', ZA: 'ZAR', MY: 'MYR', TH: 'THB', PH: 'PHP', ID: 'IDR', RU: 'RUB', UA: 'UAH',
  });
  // the currencies of the ECB reference rates (units for 1 euro); there is none for the rouble or the hryvnia
  const ECB = new Set(['EUR', 'USD', 'JPY', 'CZK', 'DKK', 'GBP', 'HUF', 'PLN', 'RON', 'SEK', 'CHF', 'ISK', 'NOK', 'TRY',
    'AUD', 'BRL', 'CAD', 'CNY', 'HKD', 'IDR', 'ILS', 'INR', 'KRW', 'MXN', 'MYR', 'NZD', 'PHP', 'SGD', 'THB', 'ZAR']);
  const API = 'https://data-api.ecb.europa.eu/service/data/EXR/';
  // the last rate before a day is at most a few days older (weekends, holidays)
  const LOOK_BACK = 10;

  /** Currency of a country ("CZ" -> "CZK"), '' when unknown. */
  function currencyOf(country) {
    return CURRENCY[String(country || '').toUpperCase()] || '';
  }

  /** Whether the ECB publishes a rate of the currency. */
  function hasRate(currency) {
    return ECB.has(currency);
  }

  function addDays(isoDate, days) {
    const [y, m, d] = isoDate.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
  }

  /**
   * A rate kept in the browser: rates = { CZK: { '2026-11-03': [24.351, '2026-11-02'] } } is the last ECB rate before
   * 3 Nov 2026 (published for 2 Nov); [0, ''] = the ECB has none. Returns [units for 1 euro, date of the rate],
   * null when there is none, undefined when it was not downloaded yet.
   */
  function lookup(rates, currency, date) {
    if (currency === 'EUR') return [1, ''];
    const v = rates && rates[currency] ? rates[currency][date] : undefined;
    if (v === undefined) return undefined;
    return Array.isArray(v) && v[0] > 0 ? v : null;
  }

  /**
   * Rate for converting an amount in `from` into `to` with the last ECB rates before `date` (the day of the payment:
   * the rate known when it was made), between two currencies other than the euro through the euro.
   * Returns { rate, date }, null when the ECB has no rate, undefined when the rates of that day are not downloaded yet.
   */
  function rateBefore(rates, from, to, date) {
    if (!ECB.has(from) || !ECB.has(to) || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return null;
    const a = lookup(rates, from, date);
    const b = lookup(rates, to, date);
    if (a === undefined || b === undefined) return undefined;
    if (!a || !b) return null;
    return { rate: b[0] / a[0], date: b[1] || a[1] };
  }

  /** Decimal places of the amounts of a currency (0 for the yen, the won or the Icelandic krona). */
  function digitsOf(currency) {
    try {
      return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
    } catch (e) {
      return 2;
    }
  }

  /** An amount in cents converted with a rate, rounded to what the target currency has (half away from zero). */
  function convert(cents, rate, currency) {
    const step = 10 ** Math.max(0, 2 - digitsOf(currency));
    const v = Math.round(Math.abs(cents * rate) / step) * step;
    return cents < 0 ? -v : v;
  }

  /** Address of the ECB rates of these currencies (without the euro) between two days, as CSV. */
  function url(currencies, start, end) {
    return `${API}D.${currencies.join('+')}.EUR.SP00.A?startPeriod=${start}&endPeriod=${end}&format=csvdata&detail=dataonly`;
  }

  /** ECB CSV -> { CZK: [['2026-11-02', 24.351], ...] } sorted by date. */
  function parseCsv(text) {
    const lines = String(text || '').split(/\r?\n/).filter((l) => l.trim());
    if (!lines.length) return {};
    const head = lines[0].split(',');
    const iCur = head.indexOf('CURRENCY');
    const iDay = head.indexOf('TIME_PERIOD');
    const iVal = head.indexOf('OBS_VALUE');
    const out = {};
    if (iCur < 0 || iDay < 0 || iVal < 0) return out;
    for (const line of lines.slice(1)) {
      const cells = line.split(',');
      const value = parseFloat(cells[iVal]);
      if (!/^[A-Z]{3}$/.test(cells[iCur]) || !/^\d{4}-\d{2}-\d{2}$/.test(cells[iDay]) || !(value > 0)) continue;
      (out[cells[iCur]] = out[cells[iCur]] || []).push([cells[iDay], value]);
    }
    for (const list of Object.values(out)) list.sort((x, y) => x[0].localeCompare(y[0]));
    return out;
  }

  /**
   * Downloads the rates that documents need (needs: [{ from, to, date }]) in one request and returns them in the
   * form kept in the browser (see lookup), with [0, ''] for a day the ECB has no rate for. fetchFn: fetch, or a
   * stand-in in the tests. A failed request throws.
   */
  async function download(needs, fetchFn) {
    const list = (needs || []).filter((n) => n && /^\d{4}-\d{2}-\d{2}$/.test(n.date || ''));
    const currencies = [...new Set(list.flatMap((n) => [n.from, n.to]).filter((c) => c !== 'EUR' && ECB.has(c)))].sort();
    if (!currencies.length) return {};
    const days = list.map((n) => n.date).sort();
    const res = await (fetchFn || fetch)(url(currencies, addDays(days[0], -LOOK_BACK), addDays(days[days.length - 1], -1)));
    // 404: no rate at all in those days
    if (!res.ok && res.status !== 404) throw new Error('ECB ' + res.status);
    const series = res.ok ? parseCsv(await res.text()) : {};
    const out = {};
    for (const n of list) {
      for (const cur of [n.from, n.to]) {
        if (!currencies.includes(cur)) continue;
        const from = addDays(n.date, -LOOK_BACK);
        const before = (series[cur] || []).filter(([day]) => day < n.date && day >= from);
        const last = before[before.length - 1];
        (out[cur] = out[cur] || {})[n.date] = last ? [last[1], last[0]] : [0, ''];
      }
    }
    return out;
  }

  /** Rates kept in the browser with newly downloaded ones added. */
  function merge(rates, fresh) {
    const out = {};
    for (const src of [rates || {}, fresh || {}]) {
      for (const [cur, days] of Object.entries(src)) out[cur] = Object.assign(out[cur] || {}, days);
    }
    return out;
  }

  return { currencyOf, hasRate, lookup, rateBefore, digitsOf, convert, url, parseCsv, download, merge, addDays, LOOK_BACK };
});
