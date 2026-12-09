/*
 * Combined Invoice for AliExpress - shared logic: amounts in cents, AliExpress receipts, allocation, search by amount.
 * Runs in the extension (content script, invoice page) and in the Node tests.
 *
 * The data comes from the official order receipt (the "Receipt" button in the order details), API
 * mtop.global.finance.taxation.invoice.queryOrderReceiptInfo. The order and nesting of the lines
 * follow how the AliExpress receipt itself renders them (tax-ui).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AliFa = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ---------------------------------------------------------------- money

  // Currency signs, the longer ones first ("US $" before "S$" and "$", "CA$" before "A$"). Signs of several
  // currencies ("kr", "R", "TL") are left out: the ISO code of the payment on the receipt decides then.
  const CURRENCY_SYMBOLS = [
    ['US $', 'USD'], ['US$', 'USD'], ['CA $', 'CAD'], ['CA$', 'CAD'], ['C$', 'CAD'], ['AU $', 'AUD'], ['AU$', 'AUD'],
    ['A$', 'AUD'], ['NZ$', 'NZD'], ['HK$', 'HKD'], ['NT$', 'TWD'], ['MX$', 'MXN'], ['R$', 'BRL'], ['S$', 'SGD'],
    ['CN¥', 'CNY'], ['JP¥', 'JPY'], ['€', 'EUR'], ['£', 'GBP'], ['₪', 'ILS'], ['₺', 'TRY'], ['₽', 'RUB'], ['₴', 'UAH'],
    ['₸', 'KZT'], ['₹', 'INR'], ['₩', 'KRW'], ['₫', 'VND'], ['฿', 'THB'], ['₱', 'PHP'], ['₦', 'NGN'], ['₾', 'GEL'],
    ['₼', 'AZN'], ['zł', 'PLN'], ['Kč', 'CZK'], ['Ft', 'HUF'], ['CHF', 'CHF'], ['lei', 'RON'], ['Lei', 'RON'],
    ['руб', 'RUB'], ['грн', 'UAH'], ['лв', 'BGN'], ['円', 'JPY'], ['¥', 'JPY'], ['$', 'USD'],
  ];
  // ISO codes of the currencies AliExpress shows prices in, and a few more, right before or after an amount
  // ("ILS 12.30", "12,30 TRY", "MXN$ 1,234.56")
  const CURRENCY_ISO = new Set(('EUR USD GBP PLN CZK HUF CHF RON BGN SEK DKK NOK ISK ILS TRY RUB UAH BYN KZT UZS GEL ' +
    'AMD AZN MDL RSD MKD BAM ALL JPY KRW CNY HKD TWD SGD MYR THB IDR PHP VND INR PKR LKR BDT AUD NZD CAD MXN BRL ARS ' +
    'CLP COP PEN UYU SAR AED QAR KWD BHD OMR JOD EGP MAD TND DZD NGN ZAR KES GHS').split(' '));
  // anywhere in the text, also in a line of a bank statement ("2026-08-18;-37.70 EUR")
  const CURRENCY_CODES = /\b(EUR|USD|GBP|PLN|CZK|HUF|CHF|RON|BGN|SEK|DKK|NOK)\b/;

  /** "€ 33,30" | "-€ 1,99" | "EUR 34.53" | "1 234,56 €" | 12.3 -> { cents, currency } or null */
  function parseMoney(input) {
    if (input === null || input === undefined) return null;
    if (typeof input === 'number') {
      return Number.isFinite(input) ? { cents: Math.round(input * 100), currency: null } : null;
    }
    const s = String(input)
      .replace(/[\u2212\u2012\u2013\u2014]/g, '-')
      .replace(/[\u00a0\u202f\u2009]/g, ' ')
      .trim();
    const m = s.match(/\d[\d.,' ]*\d|\d/);
    if (!m) return null;
    const negative = s.slice(0, m.index).includes('-');
    const num = m[0].replace(/[ ']/g, '');
    const lastSep = Math.max(num.lastIndexOf('.'), num.lastIndexOf(','));
    let intPart = num;
    let frac = '';
    if (lastSep !== -1) {
      const after = num.slice(lastSep + 1);
      // 1-2 digits after the last separator = decimals, 3 digits = thousands separator
      if (after.length >= 1 && after.length <= 2) {
        intPart = num.slice(0, lastSep);
        frac = after;
      }
    }
    intPart = intPart.replace(/[.,]/g, '');
    if (!/^\d+$/.test(intPart)) return null;
    const cents = Number(intPart) * 100 + Number((frac + '00').slice(0, 2));
    let currency = null;
    const near = (s.slice(0, m.index).match(/(?:^|[^A-Za-z])([A-Z]{3})[\s$-]*$/) ||
      s.slice(m.index + m[0].length).match(/^\s*([A-Z]{3})(?![A-Za-z])/) || [])[1];
    const code = s.match(CURRENCY_CODES);
    if (near && CURRENCY_ISO.has(near)) currency = near;
    else if (code) currency = code[1];
    else {
      for (const [sym, cur] of CURRENCY_SYMBOLS) {
        if (s.includes(sym)) { currency = cur; break; }
      }
    }
    return { cents: negative ? -cents : cents, currency };
  }

  function joinAmount(neg, int, frac, currency, locale) {
    const sym = !currency || currency === 'EUR' ? '€' : currency;
    if (locale === 'en') {
      // English format for the invoice: "€1,234.56", "-€1.55", "1,234.56 USD"
      const num = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + frac;
      return (neg ? '-' : '') + (sym === '€' ? '€' + num : num + ' ' + sym);
    }
    // Slovak format: "1 234,56 €" with non-breaking spaces
    return (neg ? '-' : '') + int.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + ',' + frac + '\u00a0' + sym;
  }

  /** 123456 -> "1 234,56 €" (Slovak by default) or "€1,234.56" (locale "en") */
  function formatMoney(cents, currency, locale) {
    if (cents === null || cents === undefined || Number.isNaN(cents)) return '';
    const abs = Math.abs(Math.round(cents));
    return joinAmount(cents < 0, String(Math.floor(abs / 100)), String(abs % 100).padStart(2, '0'), currency, locale);
  }

  /** Unit price after allocation: shows 4 decimal places when it is not a whole number of cents. */
  function formatUnit(lineCents, qty, currency, locale) {
    if (!qty || lineCents % qty === 0) return formatMoney(qty ? lineCents / qty : lineCents, currency, locale);
    const value = lineCents / qty / 100;
    const [int, frac] = Math.abs(value).toFixed(4).split('.');
    return joinAmount(value < 0, int, frac, currency, locale);
  }

  // ---------------------------------------------------------------- dates

  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

  function iso(y, m, d) {
    if (!y || !m || !d || m > 12 || d > 31) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  /** "Sep 27, 2026" | "27 Sep 2026" | "2026-09-27" | "27. 9. 2026" -> "2026-09-27" */
  function parseDate(input) {
    if (!input) return null;
    const t = String(input).trim();
    let m = t.match(/([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/);
    if (m && MONTHS[m[1].slice(0, 3).toLowerCase()]) return iso(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]);
    m = t.match(/(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})/);
    if (m && MONTHS[m[2].slice(0, 3).toLowerCase()]) return iso(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]);
    m = t.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return iso(+m[1], +m[2], +m[3]);
    m = t.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
    if (m) return iso(+m[3], +m[2], +m[1]);
    return null;
  }

  /** "2026-08-16", -2 -> "2026-08-14" (calendar days, no time zones) */
  function addDays(isoDate, days) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + days));
    return dt.toISOString().slice(0, 10);
  }

  /** "2026-09-27" -> "27. 9. 2026" */
  function formatDate(isoDate) {
    if (!isoDate) return '';
    const [y, m, d] = isoDate.split('-').map(Number);
    return `${d}. ${m}. ${y}`;
  }

  // ---------------------------------------------------------------- bank statement lines

  /** Payment date in a bank statement line: 18.08.2026, 18. 8. 2026, 2026-08-18, 2026/08/18, 2026. 8. 18., 18-08-2026, 18/08/2026, Aug 18, 2026. */
  function statementDate(line) {
    let m = line.match(/(\d{4})[-/.]\s*(\d{1,2})[-/.]\s*(\d{1,2})\.?/);
    if (m) return { text: m[0], date: iso(+m[1], +m[2], +m[3]) };
    m = line.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
    if (m) return { text: m[0], date: iso(+m[3], +m[2], +m[1]) };
    m = line.match(/(\d{1,2})-(\d{1,2})-(\d{4})/); // Dutch bank statements
    if (m) return { text: m[0], date: iso(+m[3], +m[2], +m[1]) };
    m = line.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) {
      // day first (European), unless only the other order gives a valid date
      const a = +m[1];
      const b = +m[2];
      return { text: m[0], date: a > 12 || b <= 12 ? iso(+m[3], b, a) : iso(+m[3], a, b) };
    }
    const named = parseDate(line);
    return named ? { text: '', date: named } : null;
  }

  /**
   * Payments pasted from a bank statement, one per line: an amount and an optional date in any order
   * ("37,70 18.08.2026", "2026-08-18;-37.70 EUR"). Returns [{ line, cents, currency, date }];
   * cents is null for a line without an amount, debits (negative amounts) count as positive.
   */
  function parsePayments(text) {
    const out = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      const d = statementDate(line);
      const rest = d && d.text ? line.replace(d.text, ' ') : line;
      const amounts = rest.match(/-?\d{1,3}(?:[ .'\u00a0]\d{3})+[.,]\d{2}(?!\d)|-?\d+[.,]\d{2}(?!\d)/g) || [];
      const money = parseMoney(amounts.length ? amounts[amounts.length - 1] : rest);
      const whole = parseMoney(rest);
      out.push({
        line,
        cents: money && money.cents ? Math.abs(money.cents) : null,
        currency: whole ? whole.currency : null,
        date: d ? d.date : null,
      });
    }
    return out;
  }

  // ---------------------------------------------------------------- receipt

  // sign -1: AliExpress sends a positive number that is subtracted from the total (discounts).
  // sign  0: taken with the sign it came with.
  // Labels are in English, they are printed on the invoice.
  const CHARGE_FIELDS = [
    { key: 'shippingFee', label: 'Shipping', sign: 0 },
    { key: 'totalDiscountAmount', label: 'Discount', sign: -1 },
    { key: 'adjustPriceAmount', label: 'Price adjustment', sign: 0 },
    { key: 'totalApplicableFeeAmount', label: 'Applicable fee', sign: 0 },
    { key: 'totalTaxAmount', label: 'Tax', sign: 0 },
    {
      key: 'totalReceivableTaxAmount', label: 'Shipping and fees', sign: 0,
      children: [
        { key: 'totalHandlingFeeAmount', label: 'handling fee' },
        { key: 'totalDutyAmount', label: 'customs duty' },
      ],
    },
    {
      key: 'totalSubsidyTaxAmount', label: 'AliExpress fee reduction', sign: -1,
      children: [
        { key: 'platformTaxCouponSubsidyAmount', label: 'import charge coupon' },
        { key: 'taxationSubsidyAmount', label: 'buy 3+, import charges on us' },
        { key: 'mergeTaxDiscountAmount', label: 'import charge benefits' },
      ],
    },
    { key: 'totalRefundTaxAmount', label: 'VAT adjustment', sign: 0 },
  ];
  // parts of "Shipping and fees" printed as lines of their own (normalizeReceipt)
  const SPLIT_FEES = { totalDutyAmount: 'Customs duty', totalHandlingFeeAmount: 'Handling fee' };

  function maskCard(cardNo) {
    if (!cardNo) return '';
    const digits = String(cardNo).replace(/\D/g, '');
    return digits ? '****' + digits.slice(-4) : String(cardNo);
  }

  /**
   * Raw receipt from the API -> order with amounts in cents.
   * Invariant: itemsTotalCents + sum of charges + residualCents === totalCents.
   */
  function normalizeReceipt(raw, fallbackOrderId) {
    const r = raw || {};
    const warnings = [];
    const notes = [];

    const total = parseMoney(r.orderTotal);
    const itemsTotal = parseMoney(r.itemsTotal);
    const payment = parseMoney(r.paymentInfo && r.paymentInfo.paymentAmountStr);
    let currency = (total && total.currency) || (itemsTotal && itemsTotal.currency) || (payment && payment.currency) || 'EUR';
    // a bare "$" or "¥" is the sign of several currencies: the ISO code of the payment decides when it is the same amount
    if (total && payment && payment.currency && payment.cents === total.cents &&
      /^[$¥]$/.test(String(r.orderTotal).replace(/[\d.,'\s\u2212-]/g, ''))) currency = payment.currency;

    const items = (Array.isArray(r.subOrders) ? r.subOrders : []).map((s) => {
      const unit = parseMoney(s.amount);
      const qty = Math.max(1, parseInt(s.itemCount, 10) || 1);
      const unitCents = unit ? unit.cents : 0;
      return {
        title: String(s.itemTitle || '').trim(),
        sku: String(s.relateInfo || '').trim(),
        seller: String(s.sellerName || '').trim(),
        unitCents,
        qty,
        lineCents: unitCents * qty,
        img: s.imgUrl || '',
      };
    });
    const itemLinesCents = items.reduce((a, i) => a + i.lineCents, 0);
    const itemsTotalCents = itemsTotal ? itemsTotal.cents : itemLinesCents;
    if (!itemsTotal) warnings.push({ code: 'noSubtotal' });

    const charges = [];
    for (const f of CHARGE_FIELDS) {
      const v = parseMoney(r[f.key]);
      if (!v || v.cents === 0) continue;
      const cents = f.sign === -1 ? -Math.abs(v.cents) : v.cents;
      const children = (f.children || [])
        .map((c) => ({ key: c.key, label: c.label, money: parseMoney(r[c.key]) }))
        .filter((c) => c.money && c.money.cents !== 0)
        .map((c) => ({ key: c.key, label: c.label, cents: c.money.cents }));
      charges.push({ key: f.key, label: f.label, cents, flexible: f.sign === 0, children });
    }

    let totalCents = total ? total.cents : null;
    if (totalCents === null) {
      warnings.push({ code: 'noTotal' });
      totalCents = itemsTotalCents + charges.reduce((a, c) => a + c.cents, 0);
    }

    const sumOf = () => itemsTotalCents + charges.reduce((a, c) => a + c.cents, 0);

    // AliExpress sometimes shows symbolic shipping on the receipt (typically €0.01) that it leaves out of
    // the order total. Only for tiny amounts, larger shipping is never dropped this way.
    const shipping = charges.find((c) => c.key === 'shippingFee');
    if (shipping && Math.abs(shipping.cents) <= 10 && sumOf() !== totalCents && sumOf() - shipping.cents === totalCents) {
      charges.splice(charges.indexOf(shipping), 1);
      notes.push({ code: 'pennyShipping', cents: shipping.cents, currency });
    }

    // If the sum does not match, try flipping the sign of lines where AliExpress does not make it clear.
    if (sumOf() !== totalCents) {
      const flexible = charges.filter((c) => c.flexible);
      const combos = 1 << flexible.length;
      for (let mask = 1; mask < combos; mask++) {
        const delta = flexible.reduce((a, c, i) => a + (mask & (1 << i) ? -2 * c.cents : 0), 0);
        if (sumOf() + delta === totalCents) {
          flexible.forEach((c, i) => {
            if (mask & (1 << i)) {
              c.cents = -c.cents;
              notes.push({ code: 'signFlip', label: c.label });
            }
          });
          break;
        }
      }
    }
    // customs duty and a handling fee in "Shipping and fees" get lines of their own: the receipt has them as parts of it
    const fees = charges.find((c) => c.key === 'totalReceivableTaxAmount');
    if (fees && fees.cents > 0) {
      const parts = Object.keys(SPLIT_FEES).map((key) => fees.children.find((c) => c.key === key && c.cents > 0)).filter(Boolean);
      const partsCents = parts.reduce((a, c) => a + c.cents, 0);
      if (parts.length && partsCents <= fees.cents) {
        const split = parts.map((c) => ({ key: c.key, label: SPLIT_FEES[c.key], cents: c.cents, flexible: false, children: [] }));
        const rest = fees.cents - partsCents;
        charges.splice(charges.indexOf(fees), 1, ...(rest ? [Object.assign({}, fees, { cents: rest, children: [] })] : []), ...split);
      }
    }

    const residualCents = totalCents - sumOf();
    if (residualCents !== 0) {
      warnings.push({ code: 'residual', cents: residualCents, currency });
    }
    const itemsDiffCents = itemsTotalCents - itemLinesCents;

    const p = r.paymentInfo || {};
    const paid = p.paymentAmount !== undefined && p.paymentAmount !== null && p.paymentAmount !== ''
      ? parseMoney(String(p.paymentAmount))
      : parseMoney(p.paymentAmountStr);
    const bonus = Number(p.bonusAmount) > 0 ? parseMoney(p.bonusAmountStr || String(p.bonusAmount)) : null;
    const bonusCents = bonus ? Math.abs(bonus.cents) : 0;
    const paidCents = paid ? paid.cents : totalCents - bonusCents;

    // includedTaxDisplay = VAT amount included in the price; includeTax = only a "true" flag (EU warehouse, VAT included without an amount)
    const includedTax = parseMoney(r.includedTaxDisplay);
    const vatIncluded = !!includedTax || String(r.includeTax).toLowerCase() === 'true';
    let refund = null;
    if (r.refundInfo && (r.refundInfo.refundAmount || r.refundInfo.refundCount)) {
      const ra = parseMoney(r.refundInfo.refundAmount);
      refund = { count: Number(r.refundInfo.refundCount) || 1, cents: ra ? Math.abs(ra.cents) : null };
      warnings.push(refund.cents !== null ? { code: 'refund', cents: refund.cents, currency } : { code: 'refundUnknown' });
    }

    return {
      orderId: String(r.orderId || fallbackOrderId || ''),
      orderTime: r.orderTime || '',
      orderDate: parseDate(r.orderTime),
      paidOn: p.paymentDate || '',
      paidDate: parseDate(p.paymentDate),
      paymentMethod: p.methodName || '',
      card: maskCard(p.cardNo),
      currency,
      items,
      itemsTotalCents,
      itemsDiffCents,
      charges,
      totalCents,
      residualCents,
      includedTaxCents: includedTax ? includedTax.cents : null,
      vatIncluded,
      bonusCents,
      paidCents,
      refund,
      sellers: [...new Set(items.map((i) => i.seller).filter(Boolean))],
      notes,
      warnings,
    };
  }

  // ---------------------------------------------------------------- invoice lines

  /** Splits amount (cents) by weights so that the sum matches to the cent (largest remainder method). */
  function allocate(amount, weights) {
    const n = weights.length;
    if (!n) return [];
    let w = weights.map((x) => Math.max(0, x));
    let W = w.reduce((a, x) => a + x, 0);
    if (W === 0) { w = weights.map(() => 1); W = n; }
    const parts = w.map((x, i) => {
      const num = amount * x;
      const base = Math.floor(num / W);
      return { i, base, rest: num - base * W };
    });
    let remaining = amount - parts.reduce((a, p) => a + p.base, 0);
    const order = parts.slice().sort((a, b) => b.rest - a.rest || a.i - b.i);
    for (let k = 0; remaining > 0; k = (k + 1) % n, remaining--) order[k].base += 1;
    return parts.map((p) => p.base);
  }

  /**
   * Lines of one order on the invoice.
   * mode "detail": items at AliExpress prices + shipping, discounts and fees as separate lines.
   * mode "allocated": shipping, discounts and fees spread into the item prices.
   * The lines always add up to exactly totalCents.
   */
  function orderLines(order, mode) {
    const lines = [];
    // marks of lines changed or added on the invoice page (see applyOrderChanges)
    const marks = (x) => Object.assign({}, x.ref !== undefined ? { ref: x.ref } : {}, x.manual ? { manual: x.manual } : {},
      x.changed ? { changed: true } : {}, x.changedFields ? { changedFields: x.changedFields } : {});
    if (mode === 'allocated' && order.items.length) {
      const extra = order.totalCents - order.items.reduce((a, i) => a + i.lineCents, 0);
      const shares = allocate(extra, order.items.map((i) => i.lineCents));
      order.items.forEach((it, k) => {
        lines.push(Object.assign({ kind: 'item', title: it.title, sku: it.sku, img: it.img, qty: it.qty, origUnitCents: it.unitCents, lineCents: it.lineCents + shares[k] }, marks(it)));
      });
    } else {
      for (const it of order.items) {
        lines.push(Object.assign({ kind: 'item', title: it.title, sku: it.sku, img: it.img, qty: it.qty, unitCents: it.unitCents, lineCents: it.lineCents }, marks(it)));
      }
      if (order.itemsDiffCents) {
        lines.push({ kind: 'diff', key: 'items', label: 'Item price adjustment', lineCents: order.itemsDiffCents });
      }
      for (const c of order.charges) {
        lines.push(Object.assign({ kind: 'charge', key: c.key, label: c.label, lineCents: c.cents, children: c.children }, marks(c)));
      }
      if (order.residualCents) {
        lines.push({ kind: 'diff', key: 'other', label: 'Other adjustment', lineCents: order.residualCents });
      }
    }
    const sum = lines.reduce((a, l) => a + l.lineCents, 0);
    if (sum !== order.totalCents) {
      // should not happen; a visible line is better than a silent mismatch
      lines.push({ kind: 'diff', key: 'rounding', label: 'Rounding', lineCents: order.totalCents - sum });
    }
    return lines;
  }

  function vatRate(totalCents, taxCents) {
    if (!taxCents || totalCents <= taxCents) return null;
    const rate = (taxCents / (totalCents - taxCents)) * 100;
    const rounded = Math.round(rate);
    return Math.abs(rate - rounded) <= 0.6 ? rounded : null;
  }

  // ---------------------------------------------------------------- changes typed on the invoice page

  /**
   * An order with the changes typed on the invoice page. changes: {
   *   items: { [item index]: { qty, unitCents } }   quantity and unit price of a receipt item,
   *   charges: { [charge key]: cents }             amount of a shipping, discount or fee line,
   *   added: [{ id, kind: 'item', qty, unitCents } | { id, kind: 'fee', cents }]   lines added by hand
   * }
   * Line amounts, the order total and the paid amount follow the changes, and the VAT included in the total is
   * calculated again at the rate of the receipt, so the totals stay exact. Items get `ref` (their index, or "m" + id
   * of a line added by hand) and changed lines `changed`. An order without a real change is returned as it is,
   * with the amounts of the receipt.
   */
  function applyOrderChanges(order, changes) {
    const ch = changes || {};
    const itemChanges = ch.items || {};
    const chargeChanges = ch.charges || {};
    const added = (Array.isArray(ch.added) ? ch.added : []).filter((a) => a && (a.kind === 'item' || a.kind === 'fee'));
    let changed = added.length > 0;
    const items = order.items.map((it, i) => {
      const c = itemChanges[i] || {};
      const qty = Number.isInteger(c.qty) && c.qty > 0 ? c.qty : it.qty;
      const unitCents = Number.isInteger(c.unitCents) ? c.unitCents : it.unitCents;
      if (qty === it.qty && unitCents === it.unitCents) return Object.assign({}, it, { ref: i });
      changed = true;
      const fields = [qty !== it.qty ? 'qty' : '', unitCents !== it.unitCents ? 'unit' : ''].filter(Boolean);
      return Object.assign({}, it, { ref: i, qty, unitCents, lineCents: unitCents * qty, changed: true, changedFields: fields });
    });
    const charges = order.charges.map((c) => {
      const cents = chargeChanges[c.key];
      if (!Number.isInteger(cents) || cents === c.cents) return c;
      changed = true;
      return Object.assign({}, c, { cents, children: [], changed: true });
    });
    if (!changed) return order;
    for (const a of added) {
      const id = String(a.id);
      if (a.kind === 'item') {
        const qty = Number.isInteger(a.qty) && a.qty > 0 ? a.qty : 1;
        const unitCents = Number.isInteger(a.unitCents) ? a.unitCents : 0;
        items.push({ title: '', sku: '', seller: '', unitCents, qty, lineCents: unitCents * qty, img: '', ref: 'm' + id, manual: id });
      } else {
        charges.push({ key: 'm' + id, label: '', cents: Number.isInteger(a.cents) ? a.cents : 0, flexible: false, children: [], manual: id });
      }
    }
    const itemsTotalCents = items.reduce((a, it) => a + it.lineCents, 0) + order.itemsDiffCents;
    const totalCents = itemsTotalCents + charges.reduce((a, c) => a + c.cents, 0) + order.residualCents;
    // the prices include VAT: the VAT of the new total at the rate of the receipt
    let includedTaxCents = order.includedTaxCents;
    let taxRate = null;
    if (includedTaxCents && order.totalCents > includedTaxCents) {
      const whole = vatRate(order.totalCents, includedTaxCents);
      const rate = whole !== null ? whole : (includedTaxCents / (order.totalCents - includedTaxCents)) * 100;
      includedTaxCents = Math.round((totalCents * rate) / (100 + rate));
      taxRate = whole !== null ? whole : Math.round(rate * 100) / 100;
    }
    return Object.assign({}, order, {
      items,
      charges,
      itemsTotalCents,
      totalCents,
      includedTaxCents,
      taxRate,
      paidCents: order.paidCents + totalCents - order.totalCents,
      receiptTotalCents: order.totalCents,
      changed: true,
    });
  }

  /** Combines orders into one invoice and compares it with the bank payment. */
  function combine(orders, opts) {
    const o = opts || {};
    const sorted = orders.slice().sort((a, b) =>
      String(a.paidDate || a.orderDate || '').localeCompare(String(b.paidDate || b.orderDate || '')) ||
      a.orderId.localeCompare(b.orderId));
    const currencies = [...new Set(sorted.map((x) => x.currency))];
    const totalCents = sorted.reduce((a, x) => a + x.totalCents, 0);
    const taxKnown = sorted.filter((x) => x.includedTaxCents !== null);
    const includedTaxCents = taxKnown.length ? taxKnown.reduce((a, x) => a + x.includedTaxCents, 0) : null;
    // an order changed on the invoice page keeps the rate of its receipt
    const rateOf = (x) => (Number.isInteger(x.taxRate) ? x.taxRate : vatRate(x.totalCents, x.includedTaxCents));
    const rates = [...new Set(taxKnown.map(rateOf))];
    const bonusCents = sorted.reduce((a, x) => a + x.bonusCents, 0);
    const paidCents = sorted.reduce((a, x) => a + x.paidCents, 0);
    const bankCents = Number.isInteger(o.bankCents) ? o.bankCents : null;
    const paidDates = sorted.map((x) => x.paidDate || x.orderDate).filter(Boolean).sort();
    const warnings = [];
    if (currencies.length > 1) warnings.push({ code: 'mixedCurrency', list: currencies.join(', ') });
    if (paidDates.length && paidDates[0] !== paidDates[paidDates.length - 1]) {
      warnings.push({ code: 'multipleDays', from: paidDates[0], to: paidDates[paidDates.length - 1] });
    }
    return {
      orders: sorted.map((x) => ({ ...x, lines: orderLines(x, o.mode) })),
      currency: currencies[0] || 'EUR',
      totalCents,
      includedTaxCents,
      includedTaxComplete: taxKnown.length === sorted.length,
      vatIncludedAll: sorted.length > 0 && sorted.every((x) => x.vatIncluded),
      vatRate: rates.length === 1 ? rates[0] : null,
      bonusCents,
      paidCents,
      bankCents,
      bankDiffCents: bankCents === null ? null : bankCents - paidCents,
      firstPaidDate: paidDates[0] || null,
      lastPaidDate: paidDates[paidDates.length - 1] || null,
      warnings,
    };
  }

  // ---------------------------------------------------------------- search by bank amount

  /** Combinations of {id, cents} whose sum is exactly target. Returns at most `limit` solutions. */
  function subsetSums(entries, target, limit, maxSteps) {
    const lim = limit || 2;
    const cap = maxSteps || 300000;
    const arr = entries.filter((e) => e.cents > 0).slice().sort((a, b) => b.cents - a.cents);
    const suffix = new Array(arr.length + 1).fill(0);
    for (let i = arr.length - 1; i >= 0; i--) suffix[i] = suffix[i + 1] + arr[i].cents;
    const out = [];
    const pick = [];
    let steps = 0;
    (function dfs(i, rest) {
      if (out.length >= lim || ++steps > cap) return;
      if (rest === 0) { out.push(pick.map((e) => e.id)); return; }
      if (i >= arr.length || suffix[i] < rest) return;
      if (arr[i].cents <= rest) {
        pick.push(arr[i]);
        dfs(i + 1, rest - arr[i].cents);
        pick.pop();
      }
      dfs(i + 1, rest);
    })(0, target);
    return { solutions: out, truncated: steps > cap };
  }

  /**
   * Finds orders that add up to the bank amount. Prefers orders from one day
   * (one checkout = one payment, several orders with the same date).
   * list: [{ id, cents, date }] in page order (newest first).
   * opts.sameDayOnly: only within one day; with many orders a combination
   * across days would often match only by chance.
   */
  function findOrdersForAmount(list, targetCents, opts) {
    if (!Number.isInteger(targetCents) || targetCents <= 0) return null;
    const sameDayOnly = !!(opts && opts.sameDayOnly);
    const groups = new Map();
    for (const o of list) {
      const k = o.date || '?';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(o);
    }
    const hits = [];
    for (const [date, entries] of groups) {
      const res = subsetSums(entries, targetCents, 2);
      if (res.solutions.length) hits.push({ date, solutions: res.solutions });
    }
    if (hits.length) {
      return {
        ids: hits[0].solutions[0],
        date: hits[0].date === '?' ? null : hits[0].date,
        sameDay: true,
        ambiguous: hits.length > 1 || hits[0].solutions.length > 1,
      };
    }
    if (sameDayOnly) return null;
    const res = subsetSums(list, targetCents, 2);
    if (res.solutions.length) {
      return { ids: res.solutions[0], date: null, sameDay: false, ambiguous: res.solutions.length > 1 };
    }
    return null;
  }

  // ---------------------------------------------------------------- payments of a period

  // Orders from one checkout get numbers in steps of 2 at the 5th-6th digit from the end
  // (e.g. …10174321, …10194321, …10214321), and one checkout is one card payment.
  const CHECKOUT_STEP = 20000n;

  /** Order numbers in numeric order; numbers before other IDs (the made-up IDs of the tests). */
  function byOrderNumber(a, b) {
    const x = String(a.id);
    const y = String(b.id);
    const nx = /^\d+$/.test(x);
    const ny = /^\d+$/.test(y);
    if (nx && ny) return x.length - y.length || (x < y ? -1 : x > y ? 1 : 0);
    if (nx !== ny) return nx ? -1 : 1;
    return x.localeCompare(y);
  }

  /**
   * The orders of a period as payments, one invoice each. mode 'payment' (the default): the orders of one day whose
   * numbers form one chain in steps of CHECKOUT_STEP come from one checkout, so they are one payment; an order outside
   * a chain is a payment of its own. 'day': all orders of a day. 'order': every order alone.
   * list: [{ id, date ("YYYY-MM-DD", the day of the payment), ... }]. Returns [{ date, orders }], the oldest day first,
   * the orders of a payment by number. The same ID twice counts once.
   */
  function groupPayments(list, mode) {
    const days = new Map();
    const seen = new Set();
    for (const o of list || []) {
      if (!o || !o.id || seen.has(String(o.id))) continue;
      seen.add(String(o.id));
      const day = o.date || '';
      if (!days.has(day)) days.set(day, []);
      days.get(day).push(o);
    }
    const out = [];
    for (const day of [...days.keys()].sort()) {
      const orders = days.get(day).slice().sort(byOrderNumber);
      if (mode === 'day') {
        out.push({ date: day || null, orders });
        continue;
      }
      let group = null;
      let prev = null;
      for (const o of orders) {
        const n = /^\d+$/.test(String(o.id)) ? BigInt(o.id) : null;
        if (mode !== 'order' && group && n !== null && prev !== null && n - prev === CHECKOUT_STEP) group.orders.push(o);
        else out.push(group = { date: day || null, orders: [o] });
        prev = n;
      }
    }
    return out;
  }

  /** Days from one date to another: daysBetween("2026-11-30", "2026-12-01") = 1. */
  function daysBetween(from, to) {
    const utc = (s) => {
      const [y, m, d] = String(s).split('-').map(Number);
      return Date.UTC(y, m - 1, d);
    };
    return Math.round((utc(to) - utc(from)) / 86400000);
  }

  /**
   * Pairs the payments of a period with the lines of a bank statement (from parsePayments). A payment pairs with a
   * line of the same amount to the cent posted on the day of the payment or up to maxDays (3) days later: banks often
   * post a card payment a few days later, at the end of a month also in the next month. A refund (a credit note) pairs
   * with a line of its amount posted on or after the day of its payment. Every line pairs once. The oldest payments
   * pair first, each with the earliest line it can have; a line or a payment without a date pairs by the amount alone,
   * after the dated lines. A line in another currency than the payment does not pair.
   * payments, refunds: [{ cents, date, currency }].
   * Returns { payments: [line index or -1], refunds: [line index or -1], unused: [indexes of lines with an amount] }.
   */
  function matchStatement(lines, payments, refunds, maxDays) {
    const all = Array.isArray(lines) ? lines : [];
    const max = Number.isInteger(maxDays) ? maxDays : 3;
    const used = new Set();
    const pair = (items, maxLag) => {
      const out = items.map(() => -1);
      const queue = items.map((p, i) => i).filter((i) => items[i] && Number.isInteger(items[i].cents) && items[i].cents > 0)
        .sort((a, b) => String(items[a].date || '9999').localeCompare(String(items[b].date || '9999')) || a - b);
      for (const i of queue) {
        const p = items[i];
        let best = -1;
        let bestRank = Infinity;
        all.forEach((l, j) => {
          if (used.has(j) || !l || l.cents !== p.cents || (l.currency && p.currency && l.currency !== p.currency)) return;
          const lag = l.date && p.date ? daysBetween(p.date, l.date) : null;
          if (lag !== null && (lag < 0 || lag > maxLag)) return;
          const rank = lag === null ? Number.MAX_SAFE_INTEGER : lag;
          if (rank < bestRank) {
            best = j;
            bestRank = rank;
          }
        });
        if (best >= 0) {
          out[i] = best;
          used.add(best);
        }
      }
      return out;
    };
    const paid = pair(payments || [], max);
    const back = pair(refunds || [], Infinity);
    return {
      payments: paid,
      refunds: back,
      unused: all.map((l, j) => j).filter((j) => !used.has(j) && all[j] && Number.isInteger(all[j].cents)),
    };
  }

  // ---------------------------------------------------------------- documents made before

  // The invoices and credit notes made (printed, saved as PDF or exported) are remembered in the browser, so the
  // invoices of a month show which payments already have one. A record is the type of the document with its order
  // numbers, sorted ("invoice:8123,8124"), and keeps the number of the document and the day it was made. Records
  // older than about 18 months go away when a new one is added.
  const INVOICED_DAYS = 548;
  const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

  /** Key of a document in the list of documents made: its type and its order numbers, sorted ('' without orders). */
  function invoicedKey(type, orderIds) {
    const ids = [...new Set((orderIds || []).map(String).filter(Boolean))].sort();
    return ids.length ? `${type === 'credit' ? 'credit' : 'invoice'}:${ids.join(',')}` : '';
  }

  /** The list without damaged records and without records from more than about 18 months before today. */
  function pruneInvoiced(records, today) {
    const out = {};
    if (!records || typeof records !== 'object') return out;
    const limit = ISO_DAY.test(today || '') ? addDays(today, -INVOICED_DAYS) : '';
    for (const [key, r] of Object.entries(records)) {
      if (!/^(invoice|credit):[^\s:]+$/.test(key) || !r || typeof r !== 'object' || !ISO_DAY.test(r.d || '') || r.d < limit) continue;
      out[key] = { n: String(r.n || ''), d: r.d };
    }
    return out;
  }

  /** The list with these documents ([{ type: 'invoice'|'credit', orderIds, number }]) added as made today. */
  function markInvoiced(records, docs, today) {
    const out = pruneInvoiced(records, today);
    for (const doc of docs || []) {
      const key = invoicedKey(doc.type, doc.orderIds);
      if (key) out[key] = { n: String(doc.number || '').slice(0, 100), d: today };
    }
    return out;
  }

  /**
   * The list of this browser with the records of a settings backup added (a new installation, another computer).
   * A document this browser already knows keeps its own record.
   */
  function mergeInvoiced(records, imported, today) {
    return Object.assign(pruneInvoiced(imported, today), pruneInvoiced(records, today));
  }

  /** The list ready for invoicedState: the records and the orders on the documents of each type. */
  function invoicedIndex(records) {
    const byKey = pruneInvoiced(records, '');
    const byOrder = new Set();
    for (const key of Object.keys(byKey)) {
      const at = key.indexOf(':') + 1;
      for (const id of key.slice(at).split(',')) byOrder.add(key.slice(0, at) + id);
    }
    return { byKey, byOrder };
  }

  /**
   * Whether a document of these orders was made (index from invoicedIndex): { number, date } of the document with
   * the same orders, { partly: true } when only some of them are on documents of that type, or null.
   */
  function invoicedState(index, type, orderIds) {
    const key = invoicedKey(type, orderIds);
    if (!key || !index) return null;
    const hit = index.byKey[key];
    if (hit) return { number: hit.n, date: hit.d };
    const at = key.indexOf(':') + 1;
    return key.slice(at).split(',').some((id) => index.byOrder.has(key.slice(0, at) + id)) ? { partly: true } : null;
  }

  // ---------------------------------------------------------------- company from a delivery address

  const plainText = (s) => String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').trim();
  // a phone number or an e-mail address is never taken, even if it got into the address
  const personalData = (s) => s.includes('@') || (/^[+\d\s()./-]+$/.test(s) && (s.match(/\d/g) || []).length >= 6);

  function regionName(lang, code) {
    try {
      return new Intl.DisplayNames([lang || 'en'], { type: 'region' }).of(code) || '';
    } catch (e) {
      return '';
    }
  }

  /**
   * A company for the settings from the delivery address of an order, i.e. the fields page-bridge.js passes on
   * (contactName, address, detailAddress, detailAddress2, postCode, regionAddress "City, District, Country (other
   * name)", countryCode) -> { name, street, city: "postcode city", country named in the language lang }.
   * The user checks the result: a delivery can go to a person or to a pickup point.
   */
  function profileFromAddress(a, lang) {
    const src = a && typeof a === 'object' ? a : {};
    const ok = (s) => !!s && !personalData(s);
    const low = (s) => s.toLowerCase();
    const name = plainText(src.contactName);
    const zip = plainText(src.postCode);
    const code = /^[A-Za-z]{2}$/.test(plainText(src.countryCode)) ? plainText(src.countryCode).toUpperCase() : '';
    const region = plainText(src.regionAddress).split(',').map(plainText).filter(ok);
    // the last part of the region is the country, the parts before it the city (and its district or region)
    const countryText = region.length > 1 ? region.pop().replace(/\s*\(.*\)$/, '') : '';
    const places = [];
    for (const r of region) if (!places.some((p) => low(p) === low(r))) places.push(r);
    // the street lines without repeats; of two lines where one contains the other, one goes: the longer one if it is
    // the whole address (with the postcode or the city), otherwise the shorter one
    let lines = [];
    for (const l of [src.address, src.detailAddress, src.detailAddress2].map(plainText).filter(ok)) {
      if (!lines.some((x) => low(x) === low(l))) lines.push(l);
    }
    const whole = (l) => (!!zip && l.includes(zip)) || places.some((p) => low(l).includes(low(p)));
    lines = lines.filter((l) => !lines.some((x) => {
      if (x === l) return false;
      if (low(l).includes(low(x))) return whole(l);
      if (low(x).includes(low(l))) return !whole(x);
      return false;
    }));
    return {
      name: ok(name) ? name : '',
      street: lines.join(', '),
      city: [zip, places.join(', ')].filter(Boolean).join(' '),
      country: (code && regionName(lang, code)) || countryText,
    };
  }

  // ---------------------------------------------------------------- store

  // The store an installation comes from, known by the update URL that the store writes into the manifest. A copy
  // loaded unpacked has no update URL. Firefox writes none: there the add-on ID (with "@") and a normal installation
  // mean Firefox Add-ons, a temporary add-on from about:debugging is a "development" installation.
  const STORES = [
    { store: 'chrome', updates: /^https?:\/\/clients2\.google\.com\//, url: (id) => `https://chromewebstore.google.com/detail/${id}/reviews` },
    { store: 'edge', updates: /^https?:\/\/edge\.microsoft\.com\//, url: (id) => `https://microsoftedge.microsoft.com/addons/detail/${id}` },
  ];
  const GECKO_ID = /^[a-zA-Z0-9-._]*@[a-zA-Z0-9-._]+$/;

  /**
   * update_url of the manifest + extension id (+ installType from management.getSelf in Firefox)
   * -> { store: 'chrome'|'edge'|'firefox', url of its page for a rating } or null
   */
  function ratingStore(updateUrl, id, installType) {
    const s = STORES.find((x) => x.updates.test(String(updateUrl || '')));
    if (!s && !updateUrl && installType === 'normal' && GECKO_ID.test(String(id || ''))) {
      return { store: 'firefox', url: `https://addons.mozilla.org/firefox/addon/${id}/` };
    }
    return s && /^[a-p]{32}$/.test(String(id || '')) ? { store: s.store, url: s.url(id) } : null;
  }

  return {
    parseMoney,
    formatMoney,
    formatUnit,
    parseDate,
    formatDate,
    addDays,
    normalizeReceipt,
    allocate,
    orderLines,
    applyOrderChanges,
    combine,
    vatRate,
    subsetSums,
    findOrdersForAmount,
    parsePayments,
    groupPayments,
    matchStatement,
    daysBetween,
    invoicedKey,
    markInvoiced,
    mergeInvoiced,
    invoicedIndex,
    invoicedState,
    profileFromAddress,
    ratingStore,
    CHARGE_FIELDS,
    CHECKOUT_STEP,
  };
});
