/*
 * Combined Invoice for AliExpress - the documents of the invoice page: every invoice or credit note with its lines,
 * totals and texts in the invoice language. invoice.js prints them, export.js turns them into CSV and ISDOC.
 * Runs in the extension and in the Node tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./core.js'), require('./i18n.js'), require('./settings.js'), require('./export.js'), require('./rates.js'));
  } else {
    root.AliFaDocs = factory(root.AliFa, root.AliFaI18n, root.AliFaSettings, root.AliFaExport, root.AliFaRates);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (A, I, S, E, R) {
  'use strict';

  /**
   * Invoices of a draft: one invoice, or several invoices opened on one page ({ invoices: [draft, ...] }).
   * A payment of the invoices of a month can leave out its invoice (invoice: false) or its credit note
   * (credit: false), and its credit note can have the day the bank posted the refund (creditDate).
   * Returns [{ orders (normalized receipts), bankCents, listTotals, listStatus, invoice, credit, creditDate }].
   */
  function draftParts(draft) {
    if (!draft) return [];
    const list = Array.isArray(draft.invoices) ? draft.invoices : [draft];
    return list.filter((p) => p && Array.isArray(p.receipts) && p.receipts.length).map((p) => ({
      orders: p.receipts.map((r) => A.normalizeReceipt(r)),
      bankCents: Number.isInteger(p.bankCents) ? p.bankCents : null,
      listTotals: p.listTotals && typeof p.listTotals === 'object' ? p.listTotals : {},
      listStatus: p.listStatus && typeof p.listStatus === 'object' ? p.listStatus : {},
      invoice: p.invoice !== false,
      credit: p.credit !== false,
      creditDate: /^\d{4}-\d{2}-\d{2}$/.test(p.creditDate || '') ? p.creditDate : null,
    }));
  }

  // Titles that follow the invoice language and the type of the document: "Invoice" (and "Credit note") in any
  // language with the titles of older versions, and the neutral "Purchase summary" (and "Refund summary")
  const SUMMARY_TITLE = 'Purchase summary';
  const OLD_TITLES = ['Gutschrift', 'Helyesbítő számla', 'İade faturası', 'Счёт', 'Кредит-нота', 'Рахунок-фактура', '請求書', 'クレジットノート'];
  const INVOICE_TITLES = new Set([S.DEFAULTS.title, ...OLD_TITLES]
    .concat(...I.LANGS.map((l) => [I.tIn(l.code, 'doc.invoice'), I.tIn(l.code, 'doc.creditNote')])));
  const SUMMARY_TITLES = new Set([SUMMARY_TITLE]
    .concat(...I.LANGS.map((l) => [I.tIn(l.code, 'doc.summary'), I.tIn(l.code, 'doc.refundSummary')])));

  /** 'invoice' for "Invoice" in any language, 'summary' for the neutral title, '' for a title of the user's own. */
  function titleStyle(title) {
    if (INVOICE_TITLES.has(title)) return 'invoice';
    return SUMMARY_TITLES.has(title) ? 'summary' : '';
  }

  const isDefaultTitle = (title) => titleStyle(title) !== '';

  /** Title of a document: a default title follows the invoice language and the document type, an own one stays. */
  function titleFor(lang, title, type) {
    const style = titleStyle(title);
    if (!style) return title;
    const credit = type === 'credit';
    if (style === 'summary') return I.tIn(lang, credit ? 'doc.refundSummary' : 'doc.summary');
    return I.tIn(lang, credit ? 'doc.creditNote' : 'doc.invoice');
  }

  /** A text from the settings (EU Stock, (no tracking)) follows the invoice language while it is the default. */
  function settingText(lang, settings, field, key) {
    const v = settings[field];
    return v === S.DEFAULTS[field] ? I.tIn(lang, key) : v;
  }

  // The AliExpress company the buyer has the contract with depends on the buyer's country (AliExpress.com Terms of
  // Use, 2.1): Russia with the other "Relevant Jurisdictions", and South Korea have their own; the default supplier
  // of the settings is the one for all other countries.
  const CIS = new Set(['RU', 'AZ', 'AM', 'BY', 'GE', 'KZ', 'KG', 'MD', 'TM', 'TJ', 'UZ']);
  const SUPPLIERS = {
    cis: ['AliExpress CIS Holding Pte. Ltd.', '51 Bras Basah Road, #01-21 Lazada One', 'Singapore 189554',
      'Company Reg. No.: 201917627W', 'www.aliexpress.com'].join('\n'),
    kr: ['AliExpress Korea Holding (Singapore) Pte. Ltd.', '51 Bras Basah Road, #01-21 Lazada One', 'Singapore 189554',
      'Company Reg. No.: 202438961G', 'www.aliexpress.com'].join('\n'),
  };

  /**
   * Supplier text of the document header. The default one is the AliExpress company of the customer's country
   * (ISO code), with "Company Reg. No." in the invoice language; a text changed in the settings stays as it is.
   */
  function supplierText(lang, settings, country) {
    const s = String(settings.supplier || '');
    if (s !== S.DEFAULTS.supplier) return s;
    const own = CIS.has(country) ? SUPPLIERS.cis : country === 'KR' ? SUPPLIERS.kr : s;
    const label = I.tIn(lang, 'doc.regNo');
    return own.replace('Company Reg. No.:', label.endsWith(':') ? label : label + ':');
  }

  /** ISO code of the country of a company: from its country field, or the prefix of its VAT ID ('' if unknown). */
  function countryOf(profile) {
    return profile ? E.countryCode(profile.country, profile.icdph || profile.dic) : '';
  }

  function localeOf(lang) {
    return (I.LANGS.find((l) => l.code === lang) || I.LANGS[0]).locale;
  }

  /** Decimal separator of a language: "." or ",". */
  function decimalSeparator(lang) {
    try {
      const part = new Intl.NumberFormat(localeOf(lang)).formatToParts(1.5).find((p) => p.type === 'decimal');
      return part && part.value === ',' ? ',' : '.';
    } catch (e) {
      return '.';
    }
  }

  /** A VAT rate in the format of a language: "23 %", "23%", "5,5 %". */
  function percentText(lang, rate) {
    try {
      return new Intl.NumberFormat(localeOf(lang), { style: 'percent', maximumFractionDigits: 2 }).format(rate / 100);
    } catch (e) {
      return rate + '%';
    }
  }

  /**
   * The two sides of an exchange rate in the format of a language: { from: "1 EUR", to: "24,351 CZK" }; a rate far
   * below one is given for 100 or more units ("100 KRW = 0,0647 EUR").
   */
  function rateSides(lang, rate, from, to) {
    let unit = 1;
    while (rate * unit < 0.01 && unit < 1e6) unit *= 10;
    const num = (n, digits) => {
      try {
        return new Intl.NumberFormat(localeOf(lang), { maximumFractionDigits: digits }).format(n);
      } catch (e) {
        return String(n);
      }
    };
    return { from: `${num(unit, 0)} ${from}`, to: `${num(rate * unit, 4)} ${to}` };
  }

  /**
   * A number of the own number series: the format with the year (YYYY, or YY) and the number in the last group of
   * two or more N, with zeros in front up to its length ("YYYY/NNNN", 2026, 7 -> "2026/0007"; the N of "INV" stays).
   */
  function seriesNumber(format, year, seq) {
    let f = String(format || '').trim() || S.DEFAULTS.seriesFormat;
    if (!/NN/.test(f)) f += (/[\s/_.-]$/.test(f) ? '' : '-') + 'NNNN';
    const y = String(year);
    f = f.replace(/YYYY/g, y).replace(/YY/g, y.slice(-2));
    const runs = [...f.matchAll(/N{2,}/g)];
    const last = runs[runs.length - 1];
    return f.slice(0, last.index) + String(seq).padStart(last[0].length, '0') + f.slice(last.index + last[0].length);
  }

  /** Whether the numbers of a series format start again every year (it has the year in it). */
  const yearlySeries = (format) => /YY/.test(String(format || '').trim() || S.DEFAULTS.seriesFormat);

  // lower case inside a sentence; German nouns, abbreviations and names (VAT, AliExpress, ÁFA) keep their capitals
  function lc(lang, s) {
    if (!s || lang === 'de') return s;
    const firstWord = s.split(/[\s.-]/)[0];
    if (/\p{Lu}/u.test(firstWord.slice(1))) return s;
    return s.charAt(0).toLocaleLowerCase(localeOf(lang)) + s.slice(1);
  }

  /** Label of a charge or adjustment line in the invoice language (the English label if the key is unknown). */
  function lineLabel(lang, l) {
    const key = l.kind === 'diff' ? (l.key ? 'doc.diff.' + l.key : '') : l.key ? 'doc.charge.' + l.key : '';
    const text = key ? I.tIn(lang, key) : '';
    return text && text !== key ? text : l.label;
  }

  function paymentText(lang, o) {
    if (/card/i.test(o.paymentMethod)) return I.tIn(lang, 'doc.card') + (o.card ? ' ' + o.card : '');
    return o.paymentMethod || I.tIn(lang, 'doc.onlinePayment');
  }

  /** VAT rate of an order: a whole percentage when it is one, otherwise with two decimals. */
  function orderVatPercent(o) {
    // an order changed on the invoice page keeps the rate of its receipt
    if (o.taxRate !== undefined && o.taxRate !== null && o.includedTaxCents) return o.taxRate;
    if (!o.includedTaxCents || o.totalCents <= o.includedTaxCents) return null;
    const rate = A.vatRate(o.totalCents, o.includedTaxCents);
    return rate !== null ? rate : Math.round((o.includedTaxCents / (o.totalCents - o.includedTaxCents)) * 10000) / 100;
  }

  /** Automatic numbers stay unique: a second invoice with the same date and amount gets "-2" and so on. */
  function uniqueNumbers() {
    const used = new Set();
    return (n) => {
      let out = n;
      for (let i = 2; used.has(out); i++) out = `${n}-${i}`;
      used.add(out);
      return out;
    };
  }

  // the value of goods above which an order to the EU does not go through IOSS and its VAT is paid on import
  const IOSS_LIMIT_CENTS = 15000;

  /**
   * The documents shown on the invoice page, in the invoice language.
   * parts: from draftParts(). opts: {
   *   lang (invoice language), settings, profileId, title (title field of the toolbar), mode ('detail' | 'allocated'),
   *   euWarehouse, shipNote (the two checkboxes), docType ('invoice' | 'credit' | 'all': the invoice of every payment and
   *   right after it its credit note), show ({ logo, images, stores, status, dates, net, sign }),
   *   date (typed date of issue, '' = automatic), today ('YYYY-MM-DD'),
   *   edits (edited texts: item names by "orderId:ref", charge labels by "orderId:c:key"),
   *   numbers (typed numbers by "invoice:<k>" and "credit:<k>"),
   *   changes (quantities, prices, amounts and added lines by order ID, see A.applyOrderChanges),
   *   series ({ next: { [year or '']: next number }, made: records of the documents made, see A.markInvoiced }: the own
   *     number series of settings.numbering 'series'),
   *   rates (ECB rates kept in the browser, see AliFaRates.lookup)
   * }
   * A credit note is made only for an invoice with refunded orders, and a payment can leave out its invoice or its
   * credit note (draftParts). Every line of a document belongs to an order;
   * the lines of an order add up to its total and the orders to the total of the document.
   */
  function buildDocuments(parts, opts) {
    const lang = opts.lang;
    const T = (key, params) => I.tIn(lang, key, params);
    const dateText = (iso) => I.dateIn(lang, iso, { dateStyle: 'medium' });
    const settings = opts.settings;
    const show = opts.show || {};
    const edits = opts.edits || {};
    const numbers = opts.numbers || {};
    const changes = opts.changes || {};
    // the invoice, the credit note, or both for every payment
    const kinds = opts.docType === 'all' ? [false, true] : [opts.docType === 'credit'];
    const prefix = settings.numberPrefix || 'AE';
    const profile = settings.profiles.find((p) => p.id === opts.profileId) || settings.profiles[0];
    const country = countryOf(profile);
    const supplier = supplierText(lang, settings, country).split('\n');
    const note = String(settings.invoiceNote || '').trim();
    const style = titleStyle(opts.title);
    // "Shipped from an EU warehouse": "EU Stock" in the variant line, the way AliExpress writes it ("2pcs, PL Stock")
    const euText = opts.euWarehouse ? settingText(lang, settings, 'euNote', 'doc.euNote') : '';
    // "Shipping without tracking": "(no tracking)" on the "Shipping and fees" line
    const shipText = opts.shipNote ? settingText(lang, settings, 'shipNote', 'doc.shipNote') : '';
    const labelFor = (l) => (shipText && l.key === 'totalReceivableTaxAmount' ? `${lineLabel(lang, l)} ${shipText}` : lineLabel(lang, l));
    const invoiceNo = uniqueNumbers();
    const creditNo = uniqueNumbers();
    // own number series: a document made before keeps its number, the others get the next numbers in page order
    const series = settings.numbering === 'series'
      ? { format: String(settings.seriesFormat || '').trim() || S.DEFAULTS.seriesFormat, next: Object.assign({}, opts.series && opts.series.next), made: (opts.series && opts.series.made) || {} }
      : null;
    // the amounts also in the currency of the customer's country (when the document is in another one)
    const local = settings.localCurrency !== false ? R.currencyOf(country) : '';
    const sign = show.sign
      ? { madeBy: String(settings.signMadeBy || '').trim(), approvedBy: String(settings.signApprovedBy || '').trim(), posting: String(settings.signPosting || '').trim() }
      : null;
    const docs = [];

    /** The number of a document of these orders made before, from the own number series ('' if none). */
    const madeNumber = (type, orders) => {
      if (!series) return '';
      const r = series.made[A.invoicedKey(type, orders.map((o) => o.orderId))];
      return r && r.n ? r.n : '';
    };
    /** The next number of the own number series for a document of this date: { number, series: { key, seq } }. */
    const nextNumber = (date) => {
      const year = String(date || opts.today || '').slice(0, 4);
      const key = yearlySeries(series.format) ? year : '';
      const seq = Math.max(1, parseInt(series.next[key], 10) || 1);
      series.next[key] = seq + 1;
      return { number: seriesNumber(series.format, year, seq), series: { key, seq } };
    };

    parts.forEach((part, k) => {
      const inv = A.combine(part.orders.map((o) => A.applyOrderChanges(o, changes[o.orderId])), { bankCents: part.bankCents, mode: opts.mode });
      // combined orders are paid on one day: issue date = payment date = order date
      const docDate = inv.lastPaidDate || inv.firstPaidDate || opts.today;
      // the automatic number has the amount paid by the receipts (the bank payment), also after changes in the lines
      const receiptPaidCents = part.orders.reduce((sum, o) => sum + o.paidCents, 0);
      const autoInvoiceNo = invoiceNo(`${prefix}-${docDate.replace(/-/g, '')}-${receiptPaidCents}`);
      const refunded = inv.orders.filter((o) => o.refund && o.refund.cents);
      const refundCents = refunded.reduce((sum, o) => sum + o.refund.cents, 0);
      // the invoice a credit note refers to: the one on the page, or typed, made before or the automatic number
      let invoiceNumber = numbers['invoice:' + k] || madeNumber('invoice', inv.orders) || autoInvoiceNo;
      for (const credit of kinds) {
        if (credit ? !refunded.length || part.credit === false : part.invoice === false) continue;
        const d = documentOf(part, k, inv, credit, docDate, autoInvoiceNo, invoiceNumber, refunded, refundCents);
        if (!credit) invoiceNumber = d.number;
        docs.push(d);
      }
    });
    return docs;

    /** The invoice or the credit note of one payment. */
    function documentOf(part, k, inv, credit, docDate, autoInvoiceNo, invoiceNumber, refunded, refundCents) {
      const type = credit ? 'credit' : 'invoice';
      // quantities, prices and amounts are changed and lines added in the view with separate lines of an invoice
      const editable = !credit && opts.mode !== 'allocated';
      const cur = inv.currency;
      const money = (c) => I.moneyIn(lang, c, cur);
      // a credit note is issued today, or on the day the bank posted the refund (the invoices of a month)
      const issueDate = opts.date || (credit ? part.creditDate || opts.today : docDate);
      const autoNumber = credit ? creditNo(`${prefix}-CN-${issueDate.replace(/-/g, '')}-${refundCents}`) : autoInvoiceNo;
      // the number: typed on the page, from the own number series (of the document made before, or the next one),
      // or the automatic one
      let number = numbers[type + ':' + k] || madeNumber(type, credit ? refunded : inv.orders);
      let seriesUse = null;
      if (!number && series) ({ number, series: seriesUse } = nextNumber(issueDate));
      if (!number) number = autoNumber;

      // VAT in the prices, collected by AliExpress (IOSS, OSS, or the tax of a country outside the EU)
      const vatKnown = !credit && inv.includedTaxCents !== null && inv.includedTaxComplete;
      // a credit note: the VAT given back with the refund, when the refunded orders have one rate
      const refundRates = [...new Set(refunded.map((o) => (o.includedTaxCents ? orderVatPercent(o) : null)))];
      const refundRate = credit && refundRates.length === 1 && refundRates[0] !== null ? refundRates[0] : null;
      const refundVatCents = refundRate !== null ? -Math.round((refundCents * refundRate) / (100 + refundRate)) : null;
      // the unit price without VAT, from the one VAT rate of the invoice (the receipt has no rate for each item)
      const netRate = show.net && vatKnown && inv.vatRate !== null && inv.includedTaxCents > 0 ? inv.vatRate : null;
      const totalCents = credit ? -refundCents : inv.totalCents;

      // the amounts in the currency of the customer's country, at the last ECB rate before the day of payment (a credit
      // note: of the payment it gives back)
      let localAmounts = null;
      let localNeed = null;
      let localNone = '';
      if (local && local !== cur && totalCents) {
        const r = R.rateBefore(opts.rates, cur, local, docDate);
        if (r) {
          const vat = credit ? refundVatCents : vatKnown ? inv.includedTaxCents : null;
          const totalLocal = R.convert(totalCents, r.rate, local);
          const vatLocal = vat !== null ? R.convert(vat, r.rate, local) : null;
          localAmounts = { currency: local, from: cur, rate: r.rate, rateDate: r.date, totalCents: totalLocal, vatCents: vatLocal, baseCents: vatLocal !== null ? totalLocal - vatLocal : null };
        } else if (r === undefined) {
          localNeed = { from: cur, to: local, date: docDate };
        } else {
          localNone = R.hasRate(cur) ? local : cur;
        }
      }

      // order heading: the stores, status and date when they are switched on
      const extraOf = (o) => {
        const extra = [];
        if (show.stores && o.sellers.length) extra.push(o.sellers.join(', '));
        const status = show.status ? part.listStatus[o.orderId] : '';
        if (status) extra.push(status);
        const day = o.paidDate || o.orderDate;
        if (show.dates && day) extra.push(dateText(day));
        else if (o.paidDate && o.paidDate !== docDate) extra.push(T('doc.paidOn', { date: dateText(o.paidDate) }));
        return extra;
      };
      // allocated mode: what was spread into the item prices
      const allocationOf = (o) => {
        const list = o.charges.map((c) => lc(lang, labelFor(c)) + ' ' + money(c.cents));
        if (o.itemsDiffCents) list.unshift(lc(lang, T('doc.diff.items')) + ' ' + money(o.itemsDiffCents));
        if (o.residualCents) list.push(lc(lang, T('doc.diff.other')) + ' ' + money(o.residualCents));
        return list.length ? T('doc.includedInPrices', { list: list.join(', ') }) : '';
      };
      const orderOf = (o, lines, allocation) => ({
        orderId: o.orderId,
        date: o.paidDate || o.orderDate || null,
        extra: extraOf(o),
        allocation,
        lines,
        totalCents: credit ? -o.refund.cents : o.totalCents,
        // the total of the receipt, also when lines were changed on the invoice page
        receiptTotalCents: o.receiptTotalCents !== undefined ? o.receiptTotalCents : o.totalCents,
        changed: !!o.changed,
        vatCents: o.includedTaxCents,
        vatPercent: orderVatPercent(o),
      });
      const itemLine = (o, l, idx) => {
        const ref = l.ref !== undefined ? l.ref : idx;
        const key = o.orderId + ':' + ref;
        const eu = euText && !l.manual && !l.sku.toLowerCase().includes(euText.toLowerCase()) ? euText : '';
        // allocated mode: the unit price is often not a whole number of cents
        const unitCents = opts.mode === 'allocated' ? l.lineCents / l.qty : l.unitCents;
        return {
          kind: 'item',
          key,
          ref,
          text: edits[key] !== undefined ? edits[key] : l.manual ? T('doc.newItem') : l.title,
          sku: [l.sku, eu].filter(Boolean).join(', '),
          qty: l.qty,
          unitCents,
          // the column "Unit price excl. VAT" (show.net)
          netUnitCents: netRate !== null ? (unitCents * 100) / (100 + netRate) : null,
          lineCents: l.lineCents,
          img: l.img || '',
          editable,
          manual: l.manual || '',
          changed: !!l.changed,
          // which of the quantity ('qty') and the unit price ('unit') were changed
          changedFields: l.changedFields || [],
        };
      };
      // shipping, discount and fee lines; their labels can be edited like item names
      const chargeLine = (o, l) => {
        const nameKey = `${o.orderId}:c:${l.key}`;
        return {
          kind: 'charge',
          key: l.key || '',
          nameKey,
          text: edits[nameKey] !== undefined ? edits[nameKey] : l.manual ? T('doc.newFee') : labelFor(l),
          sku: '',
          qty: null,
          unitCents: null,
          lineCents: l.lineCents,
          img: '',
          editable,
          manual: l.manual || '',
          changed: !!l.changed,
        };
      };
      // a credit note has one line per refunded order
      const orders = credit
        ? refunded.map((o) => orderOf(o, [{ kind: 'refund', key: '', text: T('doc.refundFor', { id: o.orderId }), sku: '', qty: null, unitCents: null, lineCents: -o.refund.cents, img: '' }], ''))
        : inv.orders.map((o) => orderOf(o, o.lines.map((l, idx) => (l.kind === 'item' ? itemLine(o, l, idx)
          : l.kind === 'charge' ? chargeLine(o, l)
          // receipt sub-lines (customs duty and benefit breakdowns) are not printed, only the main lines
            : { kind: l.kind, key: l.key || '', text: labelFor(l), sku: '', qty: null, unitCents: null, lineCents: l.lineCents, img: '' })),
        opts.mode === 'allocated' ? allocationOf(o) : ''));

      return {
        k,
        type,
        credit,
        title: titleFor(lang, opts.title, type),
        // 'invoice' | 'summary' | '' (own title)
        style,
        number,
        autoNumber,
        // the number taken from the own number series ({ key, seq }); invoice.js saves the next number when it is made
        series: seriesUse,
        // the invoice a credit note refers to
        invoiceNumber,
        invoiceDate: docDate,
        // "to invoice No. ... of ..." under the title of a credit note
        reference: credit ? T(style === 'invoice' ? 'doc.toInvoiceOf' : 'doc.toDocumentOf', { number: invoiceNumber, date: dateText(docDate) }) : '',
        issueDate,
        paymentDate: credit ? null : docDate,
        // the day of payment is the day the VAT collected by AliExpress became due (VAT Directive 66a and 369n)
        taxPoint: vatKnown && inv.includedTaxCents > 0,
        methods: [...new Set(inv.orders.map((o) => paymentText(lang, o)))],
        paidByCard: inv.orders.every((o) => /card/i.test(o.paymentMethod)),
        currency: cur,
        supplier,
        customer: profile,
        country,
        logo: show.logo && profile.logo ? profile.logo : '',
        images: !!show.images,
        orders,
        totalCents,
        // VAT of an invoice as on the receipts (also in the exports)
        vatCents: vatKnown ? inv.includedTaxCents : null,
        vatRate: vatKnown ? inv.vatRate : null,
        // VAT of a credit note, worked out from the rate of the refunded orders (printed only)
        refundVatCents,
        refundVatRate: refundRate,
        // the column with the unit price without VAT
        netColumn: netRate !== null,
        // the amounts in the currency of the customer's country; localNeed: the ECB rate is not downloaded yet,
        // localNone: the currency the ECB has no rate for
        local: localAmounts,
        localNeed,
        localNone,
        // an order of more than 150 euros, not from an EU warehouse and without VAT on the receipt: its VAT is paid
        // on import
        importNote: !credit && !opts.euWarehouse && cur === 'EUR'
          && inv.orders.some((o) => !o.includedTaxCents && o.itemsTotalCents > IOSS_LIMIT_CENTS),
        // signature block (show.sign): names from the settings
        sign,
        bonusCents: credit ? 0 : inv.bonusCents,
        paidCents: credit ? -refundCents : inv.paidCents,
        refundCents,
        bankCents: inv.bankCents,
        bankDiffCents: inv.bankDiffCents,
        // quantities, prices or lines changed on the invoice page
        changed: inv.orders.some((o) => o.changed),
        editable,
        note,
        // for the checks and warnings on the page
        inv,
        part,
      };
    }
  }

  /** Column names of the CSV export in the invoice language. */
  function csvLabels(lang) {
    const T = (key) => I.tIn(lang, key);
    return {
      document: T('doc.document'),
      no: T('doc.no'),
      issueDate: T('doc.issueDate'),
      paymentDate: T('doc.paymentDate'),
      customer: T('doc.customer'),
      orderNo: T('doc.orderNo'),
      description: T('doc.description'),
      variant: T('doc.variant'),
      qty: T('doc.qty'),
      unitPrice: T('doc.unitPrice'),
      amount: T('doc.amount'),
      currency: T('doc.currency'),
      totalExclVat: T('doc.totalExclVat'),
      vatPercent: T('doc.vatPercent'),
      vat: T('doc.vat'),
      total: T('doc.total'),
      paidCredit: T('doc.paidCredit'),
      paidCard: T('doc.paidCard'),
    };
  }

  /**
   * Name of the file of one document (the title of its page, which the print window offers as the name of the PDF),
   * so the files of a folder sort by date: "2026-11-03 AliExpress 66.63 EUR AE-20261103-6663", a credit note
   * "2026-12-01 AliExpress Credit note -8.16 EUR AE-CN-20261201-816" (its name in the invoice language).
   */
  function fileTitle(d, lang) {
    const date = (d.credit ? d.issueDate : d.paymentDate || d.issueDate) || '';
    const cents = d.credit ? d.totalCents : d.paidCents;
    const amount = (cents < 0 ? '-' : '') + (Math.abs(cents) / 100).toFixed(2);
    const kind = d.credit ? I.tIn(lang, d.style === 'summary' ? 'doc.refundSummary' : 'doc.creditNote') + ' ' : '';
    return `${date} AliExpress ${kind}${amount} ${d.currency} ${d.number}`.trim();
  }

  return {
    draftParts, buildDocuments, titleFor, titleStyle, isDefaultTitle, SUMMARY_TITLE, settingText, supplierText, countryOf,
    decimalSeparator, localeOf, percentText, rateSides, seriesNumber, yearlySeries, csvLabels, fileTitle,
  };
});
