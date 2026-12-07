/*
 * Combined Invoice for AliExpress - the documents of the invoice page: every invoice or credit note with its lines,
 * totals and texts in the invoice language. invoice.js prints them, export.js turns them into CSV and ISDOC.
 * Runs in the extension and in the Node tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./core.js'), require('./i18n.js'), require('./settings.js'));
  } else {
    root.AliFaDocs = factory(root.AliFa, root.AliFaI18n, root.AliFaSettings);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (A, I, S) {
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

  const DEFAULT_TITLES = new Set([S.DEFAULTS.title].concat(...I.LANGS.map((l) => [I.tIn(l.code, 'doc.invoice'), I.tIn(l.code, 'doc.creditNote')])));

  const isDefaultTitle = (title) => DEFAULT_TITLES.has(title);

  /** Title of a document: a default title follows the invoice language and the document type, a custom one stays. */
  function titleFor(lang, title, type) {
    return DEFAULT_TITLES.has(title) ? I.tIn(lang, type === 'credit' ? 'doc.creditNote' : 'doc.invoice') : title;
  }

  /** A text from the settings (EU Stock, (no tracking)) follows the invoice language while it is the default. */
  function settingText(lang, settings, field, key) {
    const v = settings[field];
    return v === S.DEFAULTS[field] ? I.tIn(lang, key) : v;
  }

  /** Supplier text of the invoice header; the default one gets "Company Reg. No." in the invoice language. */
  function supplierText(lang, settings) {
    const s = String(settings.supplier || '');
    const label = I.tIn(lang, 'doc.regNo');
    return s === S.DEFAULTS.supplier ? s.replace('Company Reg. No.:', label.endsWith(':') ? label : label + ':') : s;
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

  /**
   * The documents shown on the invoice page, in the invoice language.
   * parts: from draftParts(). opts: {
   *   lang (invoice language), settings, profileId, title (title field of the toolbar), mode ('detail' | 'allocated'),
   *   euWarehouse, shipNote (the two checkboxes), docType ('invoice' | 'credit' | 'all': the invoice of every payment and
   *   right after it its credit note), show ({ logo, images, stores, status, dates }),
   *   date (typed date of issue, '' = automatic), today ('YYYY-MM-DD'),
   *   edits (edited texts: item names by "orderId:ref", charge labels by "orderId:c:key"),
   *   numbers (typed numbers by "invoice:<k>" and "credit:<k>"),
   *   changes (quantities, prices, amounts and added lines by order ID, see A.applyOrderChanges)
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
    const supplier = supplierText(lang, settings).split('\n');
    const note = String(settings.invoiceNote || '').trim();
    // "Shipped from an EU warehouse": "EU Stock" in the variant line, the way AliExpress writes it ("2pcs, PL Stock")
    const euText = opts.euWarehouse ? settingText(lang, settings, 'euNote', 'doc.euNote') : '';
    // "Shipping without tracking": "(no tracking)" on the "Shipping and fees" line
    const shipText = opts.shipNote ? settingText(lang, settings, 'shipNote', 'doc.shipNote') : '';
    const labelFor = (l) => (shipText && l.key === 'totalReceivableTaxAmount' ? `${lineLabel(lang, l)} ${shipText}` : lineLabel(lang, l));
    const invoiceNo = uniqueNumbers();
    const creditNo = uniqueNumbers();
    const docs = [];

    parts.forEach((part, k) => {
      const inv = A.combine(part.orders.map((o) => A.applyOrderChanges(o, changes[o.orderId])), { bankCents: part.bankCents, mode: opts.mode });
      // combined orders are paid on one day: issue date = payment date = order date
      const docDate = inv.lastPaidDate || inv.firstPaidDate || opts.today;
      // the automatic number has the amount paid by the receipts (the bank payment), also after changes in the lines
      const receiptPaidCents = part.orders.reduce((sum, o) => sum + o.paidCents, 0);
      const autoInvoiceNo = invoiceNo(`${prefix}-${docDate.replace(/-/g, '')}-${receiptPaidCents}`);
      const refunded = inv.orders.filter((o) => o.refund && o.refund.cents);
      const refundCents = refunded.reduce((sum, o) => sum + o.refund.cents, 0);
      for (const credit of kinds) {
        if (credit ? !refunded.length || part.credit === false : part.invoice === false) continue;
        docs.push(documentOf(part, k, inv, credit, docDate, autoInvoiceNo, refunded, refundCents));
      }
    });
    return docs;

    /** The invoice or the credit note of one payment. */
    function documentOf(part, k, inv, credit, docDate, autoInvoiceNo, refunded, refundCents) {
      const type = credit ? 'credit' : 'invoice';
      // quantities, prices and amounts are changed and lines added in the view with separate lines of an invoice
      const editable = !credit && opts.mode !== 'allocated';
      const cur = inv.currency;
      const money = (c) => I.moneyIn(lang, c, cur);
      // a credit note is issued today, or on the day the bank posted the refund (the invoices of a month)
      const issueDate = opts.date || (credit ? part.creditDate || opts.today : docDate);
      const autoNumber = credit ? creditNo(`${prefix}-CN-${issueDate.replace(/-/g, '')}-${refundCents}`) : autoInvoiceNo;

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
        return {
          kind: 'item',
          key,
          ref,
          text: edits[key] !== undefined ? edits[key] : l.manual ? T('doc.newItem') : l.title,
          sku: [l.sku, eu].filter(Boolean).join(', '),
          qty: l.qty,
          // allocated mode: the unit price is often not a whole number of cents
          unitCents: opts.mode === 'allocated' ? l.lineCents / l.qty : l.unitCents,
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

      const vatKnown = !credit && inv.includedTaxCents !== null && inv.includedTaxComplete;
      return {
        k,
        type,
        credit,
        title: titleFor(lang, opts.title, type),
        number: numbers[type + ':' + k] || autoNumber,
        autoNumber,
        // the invoice a credit note refers to
        invoiceNumber: numbers['invoice:' + k] || autoInvoiceNo,
        invoiceDate: docDate,
        issueDate,
        paymentDate: credit ? null : docDate,
        methods: [...new Set(inv.orders.map((o) => paymentText(lang, o)))],
        paidByCard: inv.orders.every((o) => /card/i.test(o.paymentMethod)),
        currency: cur,
        supplier,
        customer: profile,
        logo: show.logo && profile.logo ? profile.logo : '',
        images: !!show.images,
        orders,
        totalCents: credit ? -refundCents : inv.totalCents,
        vatCents: vatKnown ? inv.includedTaxCents : null,
        vatRate: vatKnown ? inv.vatRate : null,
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
    const kind = d.credit ? I.tIn(lang, 'doc.creditNote') + ' ' : '';
    return `${date} AliExpress ${kind}${amount} ${d.currency} ${d.number}`.trim();
  }

  return { draftParts, buildDocuments, titleFor, isDefaultTitle, settingText, supplierText, decimalSeparator, localeOf, csvLabels, fileTitle };
});
