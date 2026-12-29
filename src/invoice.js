/*
 * Combined Invoice for AliExpress - the invoice page: one invoice, or several invoices on one page, each starting on
 * a new printed page (one print = one PDF), or printed one after another (each its own PDF). Controls in the interface
 * language, the invoices in their own language (settings.invoiceLang). The documents come from documents.js;
 * export.js makes the CSV and ISDOC downloads.
 */
(async () => {
  'use strict';
  const A = globalThis.AliFa;
  const S = globalThis.AliFaSettings;
  const I = globalThis.AliFaI18n;
  const D = globalThis.AliFaDocs;
  const E = globalThis.AliFaExport;
  const R = globalThis.AliFaRates;
  const $ = (id) => document.getElementById(id);
  const hasExt = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
  // Firefox: its print dialog names the PDF printer differently, and a copy from its store is known by the
  // installation type (rating request below)
  const FIREFOX = location.protocol === 'moz-extension:';
  // Page margin content (@bottom-right and the like, Chrome 131+): the page numbers, and the browser then prints no
  // header and footer of its own. Firefox has none, so its invoice is printed without page margins (see invoice.css).
  const MARGIN_BOXES = typeof CSSMarginRule !== 'undefined';
  document.documentElement.classList.toggle('no-margin-boxes', !MARGIN_BOXES);

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  function todayIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // ---------------------------------------------------------------- data

  let draft = null;
  let draftKey = '';
  if (hasExt) {
    // each invoice tab reads its own draft (?draft=<id>); without it the last one
    const draftId = new URLSearchParams(location.search).get('draft');
    draftKey = draftId ? 'alifa.draft.' + draftId : 'alifa.draft';
    draft = (await chrome.storage.local.get(draftKey))[draftKey] || null;
  } else {
    // preview outside the extension (file opened directly in the browser): ?demo=multi shows several invoices,
    // window.ALIFA_DEMO can also be a draft itself
    try {
      await loadScript('../test/fixtures/receipts.js');
      const F = globalThis.ALIFA_FIXTURES;
      const demo = new URLSearchParams(location.search).get('demo') || globalThis.ALIFA_DEMO;
      if (demo && typeof demo === 'object') draft = demo;
      else draft = F ? (demo === 'multi' ? F.demoMulti : demo === 'multi-refund' ? F.demoMultiRefund : F.demoDraft) : null;
    } catch (e) { draft = null; }
  }
  let settings = await S.load();
  I.setLang(settings.lang);
  // Kept in the browser apart from the settings: the documents made before (alifa.invoiced, see A.markInvoiced), the
  // next numbers of the own number series ({ next: { [year or '']: number } }) and the ECB rates downloaded before
  // (see AliFaRates.lookup). The preview outside the extension takes them from window.ALIFA_INVOICED and so on.
  const INVOICED_KEY = 'alifa.invoiced';
  const SERIES_KEY = 'alifa.series';
  const RATES_KEY = 'alifa.rates';
  const objOf = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  let invoicedRecords = {};
  let seriesNext = {};
  let rates = {};
  if (hasExt) {
    const got = await chrome.storage.local.get([INVOICED_KEY, SERIES_KEY, RATES_KEY]);
    invoicedRecords = objOf(got[INVOICED_KEY]);
    seriesNext = objOf(objOf(got[SERIES_KEY]).next);
    rates = objOf(got[RATES_KEY]);
  } else {
    invoicedRecords = objOf(globalThis.ALIFA_INVOICED);
    seriesNext = objOf(globalThis.ALIFA_SERIES);
    rates = objOf(globalThis.ALIFA_RATES);
  }
  const docLangOf = (s) => (I.STRINGS[s.invoiceLang] ? s.invoiceLang : 'en');
  let docLang = docLangOf(settings);

  const parts = D.draftParts(draft);
  const hasRefunds = parts.some((p) => p.orders.some((o) => o.refund && o.refund.cents));
  // several documents on one page (several invoices, or the invoices of a month with their credit notes): the toolbar
  // options apply to all of them, each keeps its own number and dates
  const multi = parts.length > 1 || (hasRefunds && !!draft && draft.docType === 'all');
  const ui = {
    profileId: settings.profileId,
    title: settings.title,
    mode: settings.mode === 'allocated' ? 'allocated' : 'detail',
    // the checkboxes remember their state: they stay as last set for the next invoice
    euWarehouse: settings.euDefault !== false, // "EU Stock" on items
    shipNote: !!settings.shipNoteOn, // "(no tracking)" on Shipping and fees
    docType: 'invoice', // or 'credit': credit notes for the refunded amounts; 'all': both (several invoices)
    date: '', // date of issue typed in the toolbar ('' = automatic), one invoice only
    show: Object.assign({}, S.DEFAULTS.show, settings.show),
  };
  // the invoices of a month open with their credit notes ('all'), the credit note of a month in its own tab as 'credit'
  if (hasRefunds && draft && (draft.docType === 'credit' || draft.docType === 'all')) {
    ui.docType = draft.docType === 'credit' || parts.every((p) => !p.invoice) ? 'credit' : multi ? 'all' : 'invoice';
  }
  // changes typed on the invoice are kept with the draft, so they stay after a reload of the tab
  const saved = draft && draft.edited && typeof draft.edited === 'object' ? draft.edited : {};
  const objectOf = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.assign({}, v) : {});
  const edits = objectOf(saved.names); // edited texts: item names "orderId:ref", charge labels "orderId:c:key"
  const numbers = objectOf(saved.numbers); // typed document numbers: "invoice:<k>" / "credit:<k>" -> text
  const changes = objectOf(saved.changes); // quantities, prices, amounts and added lines by order ID (A.applyOrderChanges)
  // the orders as on their receipts, to compare a typed value with the original one
  const receiptOrders = new Map();
  for (const p of parts) for (const o of p.orders) receiptOrders.set(o.orderId, o);

  // "Save each as PDF" (saveEach): the one document on the page while it is printed alone ('' = all of them), and the
  // progress { keys, i, running, stopped }
  let only = '';
  let each = null;
  // the bar asks what to do about an empty customer; "Save anyway" answers it for this page
  let eachAsking = false;
  let emptyCustomerOk = false;

  let saveTimer = null;
  function persist() {
    if (!hasExt || !draft || !draftKey) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const value = Object.assign({}, draft, { edited: { names: edits, numbers, changes } });
      chrome.storage.local.set({ [draftKey]: value }).catch(() => {});
    }, 300);
  }

  // ---------------------------------------------------------------- where the panel is

  /** 'side' or 'top' as set; without a choice on the side in wide windows (it then has room next to the invoice). */
  function panelPlace() {
    if (settings.panel === 'side' || settings.panel === 'top') return settings.panel;
    return window.innerWidth >= 1200 ? 'side' : 'top';
  }

  function applyPanel() {
    const place = panelPlace();
    const hidden = !!settings.panelHidden;
    const cls = document.body.classList;
    cls.toggle('panel-side', !hidden && place === 'side');
    cls.toggle('panel-top', !hidden && place === 'top');
    cls.toggle('panel-hidden', hidden);
    for (const b of document.querySelectorAll('[data-panel]')) {
      b.setAttribute('aria-pressed', String(b.dataset.panel === 'hidden' ? hidden : !hidden && b.dataset.panel === place));
    }
  }

  async function setPanel(place, hidden) {
    if (place) settings.panel = place;
    settings.panelHidden = hidden;
    applyPanel();
    await S.save(settings);
  }

  // ---------------------------------------------------------------- panel above the invoice

  function openSettings() {
    if (hasExt && chrome.runtime && chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
    else window.open('options.html', '_blank');
  }

  /** The company the invoices are for has a name (an installation without a saved company has none). */
  function customerNamed() {
    const p = settings.profiles.find((x) => x.id === ui.profileId) || settings.profiles[0];
    return !!(p && String(p.name || '').trim());
  }

  function fillProfiles() {
    const sel = $('profile');
    if (!settings.profiles.some((p) => p.id === ui.profileId)) ui.profileId = settings.profiles[0].id;
    sel.innerHTML = settings.profiles.map((p) => `<option value="${esc(p.id)}">${esc(p.name || I.t('panel.noName'))}</option>`).join('');
    sel.value = ui.profileId;
    const eu = D.settingText(docLang, settings, 'euNote', 'doc.euNote');
    const ship = D.settingText(docLang, settings, 'shipNote', 'doc.shipNote');
    $('euHint').textContent = eu ? I.t('inv.euHint', { text: eu }) : '';
    $('shipHint').textContent = ship ? I.t('inv.shipHint', { text: ship, line: I.tIn(docLang, 'doc.charge.totalReceivableTaxAmount') }) : '';
  }

  function version() {
    return hasExt && chrome.runtime && chrome.runtime.getManifest ? chrome.runtime.getManifest().version : globalThis.ALIFA_VERSION;
  }

  /** Control texts in the interface language (the invoice has its own language). */
  function applyTexts() {
    document.documentElement.lang = I.lang();
    I.apply(document);
    $('lang').innerHTML = I.langOptions(I.lang());
    $('docLang').innerHTML = I.langOptions(docLang);
    const ver = version();
    $('version').textContent = I.t('brand') + ' ' + (ver ? 'v' + ver : I.t('demo'));
    fillProfiles();
  }

  /** What can be done on the invoice; in the allocated view where quantities and prices are changed. */
  function updateHint() {
    const text = [I.t(multi ? 'inv.hintMulti' : 'inv.hint', { pdf: I.t(FIREFOX ? 'inv.savePdfFirefox' : 'inv.savePdf') })];
    if (ui.mode === 'allocated' && ui.docType !== 'credit') text.push(I.t('inv.hintAllocated'));
    $('hint').textContent = text.join(' ');
  }

  function bankText(cents) {
    return cents === null || cents === undefined ? '' : I.amount(cents);
  }

  applyTexts();
  applyPanel();
  $('title').value = ui.title;
  $('eu').checked = ui.euWarehouse;
  $('ship').checked = ui.shipNote;
  for (const box of document.querySelectorAll('[data-show]')) box.checked = !!ui.show[box.dataset.show];
  $('docTypeWrap').hidden = !hasRefunds;
  // invoices and credit notes together only with several invoices on one page
  if (!multi) $('docType').querySelector('option[value="all"]').remove();
  $('docType').value = ui.docType;
  // number, date and bank amount belong to one invoice; with several, each has its own
  for (const id of ['numberWrap', 'dateWrap', 'bankWrap']) $(id).hidden = multi;
  $('bank').value = parts.length ? bankText(parts[0].bankCents) : '';
  document.querySelector(`input[name="mode"][value="${ui.mode}"]`).checked = true;

  $('profile').addEventListener('change', async (e) => {
    ui.profileId = e.target.value;
    settings.profileId = ui.profileId;
    await S.save(settings);
    render();
  });
  $('lang').addEventListener('change', async (e) => {
    I.setLang(e.target.value);
    settings.lang = I.lang();
    applyTexts();
    if (parts.length) $('bank').value = bankText(parts[0].bankCents);
    render();
    await S.save(settings);
  });
  $('docLang').addEventListener('change', async (e) => {
    docLang = e.target.value;
    settings.invoiceLang = docLang;
    fillProfiles();
    render();
    await S.save(settings);
  });
  $('title').addEventListener('input', (e) => { ui.title = e.target.value; render(); });
  $('number').addEventListener('input', (e) => {
    numbers[ui.docType + ':0'] = e.target.value;
    render();
  });
  $('bank').addEventListener('input', (e) => {
    const m = A.parseMoney(e.target.value);
    if (parts.length) parts[0].bankCents = m && m.cents > 0 ? m.cents : null;
    render();
  });
  for (const r of document.querySelectorAll('input[name="mode"]')) {
    r.addEventListener('change', async (e) => {
      ui.mode = e.target.value;
      settings.mode = ui.mode;
      await S.save(settings);
      render();
    });
  }
  // a checkbox change is saved, so it stays set for the next invoices
  $('eu').addEventListener('change', async (e) => {
    ui.euWarehouse = e.target.checked;
    settings.euDefault = ui.euWarehouse;
    render();
    await S.save(settings);
  });
  $('ship').addEventListener('change', async (e) => {
    ui.shipNote = e.target.checked;
    settings.shipNoteOn = ui.shipNote;
    render();
    await S.save(settings);
  });
  for (const box of document.querySelectorAll('[data-show]')) {
    box.addEventListener('change', async () => {
      ui.show[box.dataset.show] = box.checked;
      settings.show = Object.assign({}, ui.show);
      render();
      await S.save(settings);
    });
  }
  $('docType').addEventListener('change', (e) => {
    ui.docType = e.target.value;
    ui.date = '';
    $('docDate').value = '';
    render();
  });
  $('docDate').addEventListener('input', (e) => { ui.date = e.target.value; render(); });
  $('print').addEventListener('click', () => window.print());
  $('print2').addEventListener('click', () => window.print());
  $('each').addEventListener('click', () => saveEach());
  $('each2').addEventListener('click', () => saveEach());
  $('eachStop').addEventListener('click', stopEach);
  $('eachGo').addEventListener('click', () => saveEach());
  $('eachClose').addEventListener('click', closeEach);
  // Escape between two print windows stops the rest (the first Escape closes a print window)
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && each && each.running) stopEach(); });
  // a print of the whole page: its documents count as made (one printed alone is remembered by saveEach)
  window.addEventListener('afterprint', () => { if (!only) rememberMade(documents()); });
  $('csv').addEventListener('click', downloadCsv);
  $('isdoc').addEventListener('click', downloadIsdoc);
  $('settings').addEventListener('click', openSettings);
  $('noCustomerFill').addEventListener('click', openSettings);
  $('eachFill').addEventListener('click', openSettings);
  $('eachAnyway').addEventListener('click', () => {
    emptyCustomerOk = true;
    saveEach();
  });
  $('doc').addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('[data-fill-customer]')) openSettings();
  });

  // An installation from the Chrome Web Store, Microsoft Edge Add-ons or Firefox Add-ons asks once, from the third
  // printed invoice on, for a rating in that store. Only a count in the browser, nothing is sent anywhere; "Rate it" or
  // "No, thanks" ends the request for good. A copy loaded unpacked (no update_url), a temporary add-on in Firefox or
  // one installed from elsewhere never asks.
  const RATE_KEY = 'alifa.rate';
  const RATE_AFTER = 3;
  const RATE_TEXT = { chrome: 'inv.rate', edge: 'inv.rateEdge', firefox: 'inv.rateFirefox' };
  const updateUrl = hasExt && chrome.runtime && chrome.runtime.getManifest ? chrome.runtime.getManifest().update_url : '';
  let rate = null;
  let printedHere = false;
  const showRate = () => { $('rate').hidden = !rate || rate.done || rate.prints < RATE_AFTER; };
  const saveRate = () => chrome.storage.local.set({ [RATE_KEY]: rate }).catch(() => {});
  const endRate = () => {
    if (!rate) return;
    rate.done = true;
    saveRate();
    showRate();
  };
  // Firefox writes no update URL into the manifest: there the installation type tells a copy from Firefox Add-ons
  if (hasExt && FIREFOX && chrome.management && chrome.management.getSelf) {
    chrome.management.getSelf()
      .then((self) => setUpRate(A.ratingStore(updateUrl, chrome.runtime.id, self.installType)), () => {});
  } else {
    setUpRate(hasExt ? A.ratingStore(updateUrl, chrome.runtime.id) : null);
  }

  function setUpRate(rateStore) {
    if (!rateStore) return;
    // the text names the store; kept in data-i18n, so it stays when the interface language changes
    $('rateText').dataset.i18n = RATE_TEXT[rateStore.store];
    $('rateText').textContent = I.t($('rateText').dataset.i18n);
    $('rateLink').href = rateStore.url;
    $('rateLink').addEventListener('click', endRate);
    $('rateNo').addEventListener('click', endRate);
    chrome.storage.local.get(RATE_KEY)
      .then((r) => { rate = Object.assign({ prints: 0, done: false }, r[RATE_KEY]); showRate(); })
      .catch(() => {});
    // the print dialog of a page is counted once, also when it was closed without printing
    window.addEventListener('afterprint', () => {
      if (!rate || printedHere) return;
      printedHere = true;
      rate.prints += 1;
      saveRate();
      showRate();
    });
  }

  // the panel: on the side, at the top or hidden; at the top it scrolls away with the page and the small bar
  // with printing appears instead
  for (const b of document.querySelectorAll('[data-panel]')) {
    b.addEventListener('click', () => (b.dataset.panel === 'hidden' ? setPanel('', true) : setPanel(b.dataset.panel, false)));
  }
  $('showPanel').addEventListener('click', () => {
    if (settings.panelHidden) setPanel('', false);
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  window.addEventListener('resize', applyPanel);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => document.body.classList.toggle('toolbar-away', !entry.isIntersecting))
      .observe($('toolbar'));
  }

  // undo the changes typed on the invoice: the first click asks, the second one undoes
  let resetTimer = null;
  $('reset').addEventListener('click', () => {
    const btn = $('reset');
    if (!btn.classList.contains('armed')) {
      btn.classList.add('armed');
      btn.textContent = I.t('inv.resetConfirm');
      resetTimer = setTimeout(() => { btn.classList.remove('armed'); btn.textContent = I.t('inv.resetEdits'); }, 4000);
      return;
    }
    clearTimeout(resetTimer);
    btn.classList.remove('armed');
    btn.textContent = I.t('inv.resetEdits');
    for (const k of Object.keys(changes)) delete changes[k];
    for (const k of Object.keys(edits)) delete edits[k];
    persist();
    render();
  });

  // ---------------------------------------------------------------- changes right on the invoice

  // texts: item names, labels of shipping and fee lines, and with several invoices their numbers
  $('doc').addEventListener('input', (e) => {
    const text = e.target.closest && e.target.closest('[data-key]');
    if (text) {
      edits[text.dataset.key] = text.textContent;
      persist();
    }
    const no = e.target.closest && e.target.closest('[data-num]');
    if (no) {
      numbers[no.dataset.num] = no.textContent.trim();
      document.title = pageTitle(documents());
      persist();
    }
  });
  // one line each: Enter ends the editing; Escape puts back a number being typed
  $('doc').addEventListener('keydown', (e) => {
    const el = e.target.closest && e.target.closest('[data-num], [data-key], [data-edit]');
    if (!el) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      el.blur();
    } else if (e.key === 'Escape' && el.dataset.edit) {
      el.dataset.cancel = '1';
      el.blur();
    }
  });
  // a quantity, price or amount is selected when it gets the focus, so typing replaces it
  $('doc').addEventListener('focusin', (e) => {
    const el = e.target.closest && e.target.closest('[data-edit]');
    if (el) setTimeout(() => { if (document.activeElement === el) selectAll(el); }, 0);
  });
  // leaving the field applies the typed value: the line, the order and the invoice are calculated again
  $('doc').addEventListener('focusout', (e) => {
    const el = e.target.closest && e.target.closest('[data-edit]');
    if (!el) return;
    const next = selectorOf(e.relatedTarget);
    if (!el.dataset.cancel) applyTyped(el);
    render();
    // Tab to the next field keeps working after the invoice is drawn again
    const target = next && $('doc').querySelector(next);
    if (target) target.focus();
  });
  // lines added by hand. Pressing the mouse on a button keeps the focus in the field being typed into, so the invoice
  // is not drawn again under the mouse; the click applies the typed value first.
  $('doc').addEventListener('mousedown', (e) => {
    if (e.target.closest && e.target.closest('[data-add], [data-del]')) e.preventDefault();
  });
  $('doc').addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('[data-add], [data-del]');
    if (!btn) return;
    const active = document.activeElement;
    if (active && active !== btn && active.dataset && active.dataset.edit && $('doc').contains(active)) {
      applyTyped(active);
      active.dataset.cancel = '1'; // applied already
      active.blur();
    }
    if (btn.dataset.add) addLine(btn.dataset.order, btn.dataset.add);
    else removeLine(btn.dataset.order, btn.dataset.del);
  });
  // the footer of each invoice depends on its printed height: images change it when they load
  $('doc').addEventListener('load', updatePageCss, true);
  window.addEventListener('beforeprint', updatePageCss);
  if (hasExt && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(async (changed, area) => {
      if (area !== 'local') return;
      // documents made and the number series, also in another tab: the numbers on this page follow them
      if (changed[INVOICED_KEY]) invoicedRecords = objOf(changed[INVOICED_KEY].newValue);
      if (changed[SERIES_KEY]) seriesNext = objOf(objOf(changed[SERIES_KEY].newValue).next);
      if (!changed[S.KEY]) {
        if (changed[INVOICED_KEY] || changed[SERIES_KEY]) render();
        return;
      }
      settings = await S.load();
      if (settings.lang !== I.lang()) I.setLang(settings.lang);
      docLang = docLangOf(settings);
      applyTexts();
      applyPanel();
      render();
    });
  }

  function selectAll(el) {
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  /** CSS selector of an editable field of the invoice, to find it again after the invoice is drawn again. */
  function selectorOf(el) {
    if (!el || !el.dataset || !$('doc').contains(el)) return '';
    const attr = (name) => (el.dataset[name] !== undefined ? `[data-${name}="${CSS.escape(el.dataset[name])}"]` : '');
    if (el.dataset.edit) return attr('edit') + attr('order') + attr('ref') + attr('charge');
    if (el.dataset.key) return attr('key');
    if (el.dataset.num) return attr('num');
    if (el.dataset.add) return attr('add') + attr('order');
    if (el.dataset.del) return attr('del') + attr('order');
    return '';
  }

  const changesOf = (orderId) => changes[orderId] || (changes[orderId] = {});

  /** Removes what no longer changes anything, so an order without changes is printed as on its receipt. */
  function tidy(orderId) {
    const ch = changes[orderId];
    if (!ch) return;
    for (const k of ['items', 'charges']) if (ch[k] && !Object.keys(ch[k]).length) delete ch[k];
    if (ch.added && !ch.added.length) delete ch.added;
    if (!Object.keys(ch).length) delete changes[orderId];
  }

  /** Quantity typed on the invoice: a whole number from 1. */
  function typedQty(text) {
    const m = String(text).match(/\d+/);
    const n = m ? parseInt(m[0], 10) : 0;
    return n >= 1 && n <= 99999 ? n : null;
  }

  /** Amount typed on the invoice in cents (any usual format: 12.5, 12,50, €12.50, -3), or null. */
  function typedCents(text) {
    const m = A.parseMoney(text);
    return m && Math.abs(m.cents) < 1e9 ? m.cents : null;
  }

  /** Applies a quantity, unit price or amount typed into the field el. Values equal to the receipt are no change. */
  function applyTyped(el) {
    const orderId = el.dataset.order;
    const receipt = receiptOrders.get(orderId);
    if (!receipt) return;
    const field = el.dataset.edit;
    const text = el.textContent.trim();
    const ch = changesOf(orderId);
    if (field === 'qty' || field === 'unit') {
      const ref = el.dataset.ref;
      const value = field === 'qty' ? typedQty(text) : typedCents(text);
      if (value === null || (field === 'unit' && value < 0)) return;
      const prop = field === 'qty' ? 'qty' : 'unitCents';
      if (ref.startsWith('m')) {
        const line = (ch.added || []).find((a) => 'm' + a.id === ref);
        if (line) line[prop] = value;
      } else {
        const item = receipt.items[Number(ref)];
        if (!item) return;
        ch.items = ch.items || {};
        const now = Object.assign({ qty: item.qty, unitCents: item.unitCents }, ch.items[ref], { [prop]: value });
        if (now.qty === item.qty && now.unitCents === item.unitCents) delete ch.items[ref];
        else ch.items[ref] = now;
      }
    } else if (field === 'charge') {
      const key = el.dataset.charge;
      let cents = typedCents(text);
      if (cents === null) return;
      const line = key.startsWith('m') ? (ch.added || []).find((a) => 'm' + a.id === key) : null;
      if (line) {
        line.cents = cents;
      } else {
        const charge = receipt.charges.find((c) => c.key === key);
        if (!charge) return;
        // a discount stays a discount when the number is typed without the minus sign
        if (charge.cents < 0 && cents > 0 && !/[-−]/.test(text)) cents = -cents;
        ch.charges = ch.charges || {};
        if (cents === charge.cents) delete ch.charges[key];
        else ch.charges[key] = cents;
      }
    }
    tidy(orderId);
    persist();
  }

  /** Adds an item or a fee to an order; its name is ready for typing. */
  function addLine(orderId, kind) {
    let max = 0;
    for (const ch of Object.values(changes)) for (const a of ch.added || []) max = Math.max(max, Number(a.id) || 0);
    const id = String(max + 1);
    const ch = changesOf(orderId);
    ch.added = ch.added || [];
    ch.added.push(kind === 'item' ? { id, kind: 'item', qty: 1, unitCents: 0 } : { id, kind: 'fee', cents: 0 });
    persist();
    render();
    const name = $('doc').querySelector(`[data-key="${CSS.escape(kind === 'item' ? `${orderId}:m${id}` : `${orderId}:c:m${id}`)}"]`);
    if (name) {
      name.focus();
      selectAll(name);
    }
  }

  function removeLine(orderId, id) {
    const ch = changes[orderId];
    if (!ch || !ch.added) return;
    ch.added = ch.added.filter((a) => a.id !== id);
    delete edits[`${orderId}:m${id}`];
    delete edits[`${orderId}:c:m${id}`];
    tidy(orderId);
    persist();
    render();
  }

  /** Warning from the calculations ({ code, ... }) as text in the interface language. */
  function warnText(w) {
    if (typeof w === 'string') return w;
    const p = Object.assign({}, w);
    if (w.cents !== undefined && w.cents !== null) p.amount = I.money(w.cents, w.currency);
    if (w.from) p.from = I.date(w.from);
    if (w.to) p.to = I.date(w.to);
    return I.t('w.' + w.code, p);
  }

  // ---------------------------------------------------------------- invoices (in the invoice language)

  // function declarations: the toolbar (applyTexts above) already needs them before this point runs
  function T(key, params) {
    return I.tIn(docLang, key, params);
  }

  function dateText(iso) {
    return I.dateIn(docLang, iso, { dateStyle: 'medium' });
  }

  /** The shown documents with the current toolbar options, typed numbers and edited item names. */
  function documents() {
    return D.buildDocuments(parts, {
      lang: docLang,
      settings,
      profileId: ui.profileId,
      title: ui.title,
      mode: ui.mode,
      euWarehouse: ui.euWarehouse,
      shipNote: ui.shipNote,
      docType: ui.docType,
      show: ui.show,
      date: multi ? '' : ui.date,
      today: todayIso(),
      edits,
      numbers,
      changes,
      series: { next: seriesNext, made: A.invoicedIndex(invoicedRecords).byKey },
      rates,
    });
  }

  // ---------------------------------------------------------------- ECB rates

  // The rates a document needs and that are not in the browser yet are downloaded once; a failed download is tried
  // again when the tab is opened again (the invoice then says the amounts are missing).
  let ratesLoading = false;
  const ratesFailed = new Set();
  const needKey = (n) => `${n.from}>${n.to}@${n.date}`;

  async function loadRates(docs) {
    const needs = docs.map((d) => d.localNeed).filter((n) => n && !ratesFailed.has(needKey(n)));
    if (!needs.length || ratesLoading) return;
    ratesLoading = true;
    try {
      rates = R.merge(rates, await R.download(needs));
      if (hasExt) await chrome.storage.local.set({ [RATES_KEY]: rates }).catch(() => {});
    } catch (e) {
      for (const n of needs) ratesFailed.add(needKey(n));
    } finally {
      ratesLoading = false;
    }
    render();
  }

  /** Picture of an item from the receipt (AliExpress sometimes gives it without the protocol). */
  function imgSrc(url) {
    const u = String(url || '');
    if (u.startsWith('//')) return 'https:' + u;
    return /^https:\/\//.test(u) ? u : '';
  }

  /** One invoice or credit note as HTML (the inside of its sheet). */
  function docHtml(d) {
    const money = (c) => I.moneyIn(docLang, c, d.currency);
    const [supplierName, ...supplierRest] = d.supplier;
    const p = d.customer;
    const buyerLines = [p.street, p.city, p.country].filter(Boolean).join('\n');
    const buyerIds = [
      p.ico ? T('opt.f.ico') + ': ' + p.ico : '',
      p.dic ? T('opt.f.dic') + ': ' + p.dic : '',
      p.icdph ? T('opt.f.icdph') + ': ' + p.icdph : '',
    ].filter(Boolean).join('\n');
    const logo = d.logo ? `<img class="doc-logo" src="${esc(d.logo)}" alt="">` : '';
    // with several invoices the number is edited right on the invoice
    const number = multi
      ? `<span class="doc-no-val" contenteditable="plaintext-only" spellcheck="false" data-num="${d.type}:${d.k}">${esc(d.number)}</span>`
      : esc(d.number);

    const head = `
      <div class="doc-head">
        <div>
          ${logo}
          <h1>${esc(d.title)}</h1>
          <div class="doc-no">${esc(T('doc.no'))} ${number}</div>
          ${d.credit ? `<div class="doc-ref">${esc(d.reference)}</div>` : ''}
        </div>
        <table class="meta">
          <tr><td>${esc(T('doc.issueDate'))}</td><td>${esc(dateText(d.issueDate))}</td></tr>
          ${d.credit ? '' : `<tr><td>${esc(T(d.taxPoint ? 'doc.taxPoint' : 'doc.paymentDate'))}</td><td>${esc(dateText(d.paymentDate))}</td></tr>`}
          <tr><td>${esc(T('doc.paymentMethod'))}</td><td>${esc(d.methods.join(', '))}</td></tr>
        </table>
      </div>
      <div class="parties">
        <div class="party">
          <h2>${esc(T('doc.supplier'))}</h2>
          <div class="name">${esc(supplierName)}</div>
          <p>${esc(supplierRest.join('\n'))}</p>
        </div>
        <div class="party">
          <h2>${esc(T('doc.customer'))}</h2>
          <div class="name">${String(p.name || '').trim() ? esc(p.name) : `<button type="button" class="fill-customer no-print" data-fill-customer>${esc(I.t('inv.noCustomerDoc'))}</button>`}</div>
          <p>${esc(buyerLines)}</p>
          <p>${esc(buyerIds)}</p>
        </div>
      </div>`;

    // a quantity, price or amount that can be typed over (the view with separate lines of an invoice)
    const field = (o, l, kind, text) => `<span class="ed${(kind === 'charge' ? l.changed : (l.changedFields || []).includes(kind)) ? ' changed' : ''}" contenteditable="plaintext-only" spellcheck="false"` +
      ` data-edit="${kind}" data-order="${esc(o.orderId)}"` +
      (kind === 'charge' ? ` data-charge="${esc(l.key)}"` : ` data-ref="${esc(l.ref)}"`) + `>${esc(text)}</span>`;
    const del = (o, l) => (l.manual && l.editable
      ? `<button type="button" class="line-del no-print" data-del="${esc(l.manual)}" data-order="${esc(o.orderId)}" title="${esc(I.t('inv.removeLine'))}" aria-label="${esc(I.t('inv.removeLine'))}">×</button>`
      : '');

    // the column with the unit price without VAT (show.net, one VAT rate): one column more
    const net = d.netColumn;
    const cols = net ? 6 : 5;
    const netCell = (l) => (net ? `<td class="unit net">${l && l.netUnitCents !== null && l.netUnitCents !== undefined ? esc(money(l.netUnitCents)) : ''}</td>` : '');
    let n = 0;
    const bodies = d.orders.map((o) => {
      const orderHead = `<tr class="order-head"><td colspan="${cols}">${esc(T('doc.orderNo'))} <b>${esc(o.orderId)}</b>${o.extra.length ? ` (${esc(o.extra.join(', '))})` : ''}</td></tr>`;
      const allocation = o.allocation ? `<tr class="alloc-note"><td class="num"></td><td colspan="${cols - 1}">${esc(o.allocation)}</td></tr>` : '';
      const rows = o.lines.map((l) => {
        if (l.kind === 'refund') {
          n++;
          return `<tr class="item"><td class="num">${n}.</td><td><div class="title">${esc(l.text)}</div></td>` +
            `<td class="qty"></td>${netCell()}<td class="unit"></td><td class="sum">${esc(money(l.lineCents))}</td></tr>`;
        }
        if (l.kind === 'item') {
          n++;
          const unit = Number.isInteger(l.unitCents) ? money(l.unitCents) : I.moneyIn(docLang, l.unitCents, d.currency, 4);
          const img = d.images && imgSrc(l.img) ? `<img class="item-img" src="${esc(imgSrc(l.img))}" alt="">` : '';
          // "2 pcs": only the number is typed over, the unit follows it
          const qty = esc(I.pluralIn(docLang, l.qty, 'doc.pcs'));
          const qtyHtml = l.editable ? qty.replace(String(l.qty), field(o, l, 'qty', String(l.qty))) : qty;
          return `<tr class="item${l.manual ? ' manual' : ''}"><td class="num">${n}.</td>` +
            `<td>${img}<div class="title" contenteditable="plaintext-only" spellcheck="false" data-key="${esc(l.key)}">${esc(l.text)}</div>` +
            `${l.sku ? `<div class="sku">${esc(l.sku)}</div>` : ''}</td>` +
            `<td class="qty">${qtyHtml}</td>${netCell(l)}<td class="unit">${l.editable ? field(o, l, 'unit', unit) : esc(unit)}</td>` +
            `<td class="sum">${esc(money(l.lineCents))}${del(o, l)}</td></tr>`;
        }
        if (l.kind === 'charge') {
          // shipping, discounts and fees: label and amount can be changed
          return `<tr class="charge${l.manual ? ' manual' : ''}"><td class="num"></td>` +
            `<td><div class="label" contenteditable="plaintext-only" spellcheck="false" data-key="${esc(l.nameKey)}">${esc(l.text)}</div></td>` +
            `<td class="qty"></td>${netCell()}<td class="unit"></td>` +
            `<td class="sum">${l.editable ? field(o, l, 'charge', money(l.lineCents)) : esc(money(l.lineCents))}${del(o, l)}</td></tr>`;
        }
        // receipt sub-lines (customs duty and benefit breakdowns) are not printed on the invoice, only the main lines
        return `<tr class="${l.kind}"><td class="num"></td><td>${esc(l.text)}</td><td class="qty"></td>${netCell()}<td class="unit"></td><td class="sum">${esc(money(l.lineCents))}</td></tr>`;
      }).join('');
      // adding an item or a fee to the order (screen only)
      const add = d.editable
        ? `<tr class="add-row no-print"><td class="num"></td><td colspan="${cols - 1}">` +
          `<button type="button" class="add-btn" data-add="item" data-order="${esc(o.orderId)}" title="${esc(I.t('inv.addItemTitle'))}">${esc(I.t('inv.addItem'))}</button>` +
          `<button type="button" class="add-btn" data-add="fee" data-order="${esc(o.orderId)}" title="${esc(I.t('inv.addFeeTitle'))}">${esc(I.t('inv.addFee'))}</button></td></tr>`
        : '';
      const total = d.credit ? '' : `<tr class="order-total"><td class="num"></td><td colspan="${cols - 2}">${esc(T('doc.orderTotal'))}</td><td class="sum">${esc(money(o.totalCents))}</td></tr>`;
      return `<tbody>${orderHead}${allocation}${rows}${add}${total}</tbody>`;
    }).join('');

    const table = `
      <table class="items${net ? ' with-net' : ''}">
        <thead><tr><th class="num">#</th><th>${esc(T('doc.description'))}</th><th class="qty">${esc(T('doc.qty'))}</th>` +
        `${net ? `<th class="unit net">${esc(T('doc.unitPriceNet'))}</th>` : ''}<th class="unit">${esc(T('doc.unitPrice'))}</th><th class="sum">${esc(T('doc.amount'))}</th></tr></thead>
        ${bodies}
      </table>`;

    // Totals: without VAT, the total and "of which VAT (collected by AliExpress)" under it; a credit note with the VAT
    // given back. With the amounts in the currency of the customer's country, they are in a second column.
    const vatCents = d.credit ? d.refundVatCents : d.vatCents;
    const vatRate = d.credit ? d.refundVatRate : d.vatRate;
    const loc = d.local;
    const locMoney = (c) => (loc && c !== null && c !== undefined ? I.moneyIn(docLang, c, loc.currency) : '');
    const row = (label, value, localValue, cls) => `<tr${cls ? ` class="${cls}"` : ''}><td>${esc(label)}</td><td>${esc(value)}</td>` +
      `${loc ? `<td class="local">${esc(localValue)}</td>` : ''}</tr>`;
    const t = [];
    if (loc) t.push(`<tr class="cur-head"><td></td><td>${esc(d.currency)}</td><td class="local">${esc(loc.currency)}</td></tr>`);
    const vatLabel = vatRate !== null && vatRate !== undefined ? T('doc.vatOf', { rate: D.percentText(docLang, vatRate) }) : T('doc.vatOfAll');
    if (vatCents !== null) t.push(row(T('doc.totalExclVat'), money(d.totalCents - vatCents), locMoney(loc && loc.baseCents), 'muted'));
    if (d.bonusCents) {
      t.push(row(T('doc.total'), money(d.totalCents), locMoney(loc && loc.totalCents)));
      if (vatCents !== null) t.push(row(vatLabel, money(vatCents), locMoney(loc && loc.vatCents), 'muted'));
      t.push(row(T('doc.paidCredit'), money(-d.bonusCents), ''));
      t.push(row(T('doc.paidCard'), money(d.paidCents), '', 'grand'));
    } else {
      t.push(row(T('doc.total'), money(d.totalCents), locMoney(loc && loc.totalCents), 'grand'));
      if (vatCents !== null) t.push(row(vatLabel, money(vatCents), locMoney(loc && loc.vatCents), 'muted'));
    }
    let rateLine = '';
    if (loc) {
      const sides = D.rateSides(docLang, loc.rate, loc.from, loc.currency);
      rateLine = `<p class="rate-line">${esc(T('doc.localRate', { date: dateText(loc.rateDate), from: sides.from, to: sides.to }))}</p>`;
    }
    const totals = `<div class="totals${loc ? ' with-local' : ''}"><table>${t.join('')}</table>${rateLine}</div>`;

    // an order of more than 150 euros: its VAT is paid on import, by the buyer
    const importNote = d.importNote ? `<p class="doc-note">${esc(T('doc.importVat'))}</p>` : '';
    // signatures and posting (show.sign): names from the settings, a line for each signature
    const sign = d.sign ? `
      <table class="sign">
        <tr><td>${esc(T('doc.signMadeBy'))}:</td><td class="sign-name">${esc(d.sign.madeBy)}</td><td class="sign-line">${esc(T('doc.signature'))}:</td></tr>
        <tr><td>${esc(T('doc.signApprovedBy'))}:</td><td class="sign-name">${esc(d.sign.approvedBy)}</td><td class="sign-line">${esc(T('doc.signature'))}:</td></tr>
        <tr><td>${esc(T('doc.signPosting'))}:</td><td class="sign-name">${esc(d.sign.posting)}</td><td></td></tr>
      </table>` : '';
    // note at the bottom of the invoice from the settings (empty = none)
    const foot = d.note ? `<p class="doc-foot">${esc(d.note)}</p>` : '';
    return head + table + totals + importNote + sign + foot;
  }

  /** The check against the bank amount and the warnings (screen only, in the interface language). */
  function renderChecks(docs) {
    const check = $('check');
    const uiMoney = (c, cur) => I.money(c, cur);
    const cur = docs.length ? docs[0].currency : 'EUR';
    const refunded = (list) => I.t('inv.checkRefund', { amount: uiMoney(list.reduce((sum, d) => sum + d.refundCents, 0), cur) });
    if (ui.docType === 'credit') {
      check.className = 'check';
      check.textContent = refunded(docs);
    } else if (multi) {
      // with invoices and credit notes on one page, the invoices are checked against the bank
      const invoiceDocs = docs.filter((d) => !d.credit);
      const creditDocs = docs.filter((d) => d.credit);
      const bad = invoiceDocs.filter((d) => d.bankDiffCents !== null && d.bankDiffCents !== 0);
      // the invoices of a month have a bank amount only when their payment was found on the pasted statement
      const checked = invoiceDocs.filter((d) => d.bankDiffCents !== null).length;
      const invoices = I.plural(invoiceDocs.length, 'plural.invoices');
      const amount = uiMoney(invoiceDocs.reduce((sum, d) => sum + d.paidCents, 0), cur);
      check.className = bad.length ? 'check bad' : checked ? 'check ok' : 'check';
      const text = bad.length ? I.t('inv.multiBad', { bad: bad.length, n: invoiceDocs.length })
        : !checked ? I.t('inv.multiNone', { invoices, amount })
          : checked < invoiceDocs.length ? I.t('inv.multiSome', { ok: checked, n: invoiceDocs.length, amount })
            : I.t('inv.multiOk', { invoices, amount });
      check.textContent = text + (creditDocs.length ? ' ' + refunded(creditDocs) : '');
    } else {
      const d = docs[0];
      if (d.bankDiffCents === null) {
        check.className = 'check';
        check.textContent = I.t('inv.checkNone', { amount: uiMoney(d.paidCents, d.currency) });
      } else if (d.bankDiffCents === 0) {
        check.className = 'check ok';
        check.textContent = I.t('inv.checkOk', { amount: uiMoney(d.paidCents, d.currency) });
      } else {
        check.className = 'check bad';
        check.textContent = I.t('inv.checkBad', {
          orders: uiMoney(d.paidCents, d.currency),
          bank: uiMoney(d.bankCents, d.currency),
          diff: uiMoney(Math.abs(d.bankDiffCents), d.currency),
        });
      }
    }

    const warnings = [];
    for (const d of docs) {
      // a credit note next to its invoice: the warnings of the payment are there once
      if (d.credit && ui.docType === 'all' && d.part.invoice) continue;
      const inv = d.inv;
      // with several invoices, an invoice's own warnings name the invoice; order warnings name the order
      const ofInvoice = (text) => (multi ? I.t('inv.warnInvoice', { number: d.number, text }) : text);
      if (multi && !d.credit && d.bankDiffCents) {
        warnings.push(I.t('inv.multiDiff', {
          number: d.number,
          orders: uiMoney(d.paidCents, d.currency),
          bank: uiMoney(d.bankCents, d.currency),
          diff: uiMoney(Math.abs(d.bankDiffCents), d.currency),
        }));
      }
      for (const w of inv.warnings) warnings.push(ofInvoice(warnText(w)));
      // a refund with its amount is on the credit note: no warning when the credit note is on the page
      const creditShown = ui.docType === 'credit' || (ui.docType === 'all' && d.part.credit);
      for (const o of inv.orders) {
        for (const w of o.warnings.concat(o.notes)) {
          if (creditShown && w.code === 'refund' && w.cents) continue;
          warnings.push(I.t('inv.warnOrder', { id: o.orderId, text: warnText(w) }));
        }
        // the order list against the receipt, not against lines changed on the invoice page
        const receiptTotal = o.receiptTotalCents !== undefined ? o.receiptTotalCents : o.totalCents;
        const listed = d.part.listTotals[o.orderId];
        if (Number.isInteger(listed) && listed !== receiptTotal) {
          warnings.push(I.t('inv.warnListTotal', { id: o.orderId, list: uiMoney(listed, d.currency), receipt: uiMoney(receiptTotal, d.currency) }));
        }
      }
    }
    // the amounts in the currency of the company's country: the ECB rate could not be downloaded, or the ECB has none
    const failed = docs.filter((d) => d.localNeed && ratesFailed.has(needKey(d.localNeed))).map((d) => d.localNeed.to);
    for (const c of new Set(failed)) warnings.push(I.t('inv.rateFailed', { currency: c }));
    for (const c of new Set(docs.map((d) => d.localNone).filter(Boolean))) warnings.push(I.t('inv.rateNone', { currency: c }));
    $('warnings').innerHTML = warnings.map((w) => `<li>${esc(w)}</li>`).join('');

    // changes typed on the invoice, and the check in the small bar of a hidden panel
    $('edited').hidden = !docs.some((d) => d.changed) && !Object.keys(edits).length;
    const mini = $('miniCheck');
    mini.className = 'mini-check' + (check.classList.contains('ok') ? ' ok' : check.classList.contains('bad') ? ' bad' : '');
    mini.textContent = check.classList.contains('ok') ? '✓' : check.classList.contains('bad') ? '✗' : '';
    mini.title = check.textContent;
  }

  /** Title of the page, offered by the print window as the name of the PDF: one document by its date (D.fileTitle). */
  function pageTitle(docs) {
    if (!docs.length) return I.t('storeName');
    if (docs.length === 1) return D.fileTitle(docs[0], docLang);
    return `${docs[0].title} ${docs[0].number} - ${docs[docs.length - 1].number}`;
  }

  // ---------------------------------------------------------------- print footer

  // Chrome cannot restart the page numbers for each invoice of a longer document. So with several invoices
  // an invoice that surely fits on one page gets "Page 1 of 1", as when printed alone, and a longer one
  // its number on every page. The printable height of A4 with the page margins of invoice.css is 271 mm;
  // the sheet on screen is a little narrower than the printed page, so its text is never shorter.
  const MM = 96 / 25.4;
  const ONE_PAGE_MM = 262;

  function fitsOnePage(sheet) {
    const last = sheet.lastElementChild;
    if (!last) return true;
    const style = getComputedStyle(sheet);
    const top = sheet.getBoundingClientRect().top + parseFloat(style.paddingTop || 0);
    const bottom = last.getBoundingClientRect().bottom + parseFloat(getComputedStyle(last).marginBottom || 0);
    return (bottom - top) / MM <= ONE_PAGE_MM;
  }

  /** Print footer "Page 1 of 2" in the invoice language (CSS @page margin box); each invoice is a named page. */
  function updatePageCss() {
    // Without margin boxes (Firefox) the page has no margins, so the browser has no room for its header and footer
    // (title, address of the page, date); the margins are the padding of each printed sheet (invoice.css)
    if (!MARGIN_BOXES) {
      $('pageCss').textContent = '@page { margin: 0; }';
      return;
    }
    // one document on the page, also one of several printed alone: "Page 1 of 2" counted by the browser
    const sheets = [...document.querySelectorAll('#doc > .doc[data-page]')];
    if (!sheets.length) {
      const content = T('doc.page').split('{pages}')
        .map((chunk) => chunk.split('{page}').map((s) => JSON.stringify(s)).join(' counter(page) '))
        .join(' counter(pages) ');
      $('pageCss').textContent = `@page { @bottom-right { content: ${content}; } }`;
      return;
    }
    $('pageCss').textContent = sheets.map((sheet) => {
      // the number as it is on the invoice now (it may have been typed after the page was drawn)
      const no = sheet.querySelector('[data-num]');
      const text = fitsOnePage(sheet) ? T('doc.page', { page: 1, pages: 1 }) : (no && no.textContent.trim()) || sheet.dataset.number;
      return `@page ${sheet.dataset.page} { @bottom-right { content: ${JSON.stringify(text)}; } }`;
    }).join('\n');
  }

  // ---------------------------------------------------------------- render

  function render() {
    const main = $('doc');
    main.lang = docLang;
    updateHint();
    const named = customerNamed();
    $('noCustomer').hidden = named;
    // "Save each as PDF" waited for the company: it can go on now
    if (named && eachAsking) showEach(I.t('inv.customerFilled'), 'go');
    const docs = documents();
    if (!docs.length) {
      main.innerHTML = `<article class="doc"><p class="empty">${esc(I.t('inv.empty'))}</p></article>`;
      $('check').textContent = '';
      $('warnings').innerHTML = '';
      $('edited').hidden = true;
      $('miniCheck').textContent = '';
      document.title = pageTitle(docs);
      return;
    }
    // a default title follows the invoice language and the document type: the field shows it as it is printed
    if (D.isDefaultTitle(ui.title) && document.activeElement !== $('title')) $('title').value = docs[0].title;
    $('bankCur').textContent = I.currencySymbol(docs[0].currency);
    if (!multi) {
      const d = docs[0];
      if (numbers[ui.docType + ':0'] === undefined && document.activeElement !== $('number')) $('number').value = d.number;
      if (!ui.date && document.activeElement !== $('docDate')) $('docDate').value = d.issueDate;
    }
    renderChecks(docs);
    // "Save each as PDF" prints one document of several alone
    const shown = only ? docs.filter((d) => docKey(d) === only) : [];
    const several = multi && !shown.length;
    // named pages only for the footers in the page margins: without them Firefox adds an empty page at the end
    main.innerHTML = (shown.length ? shown : docs).map((d, i) => (several
      ? `<article class="doc" data-page="invoice${i + 1}" data-number="${esc(d.number)}"${MARGIN_BOXES ? ` style="page: invoice${i + 1}"` : ''}>${docHtml(d)}</article>`
      : `<article class="doc">${docHtml(d)}</article>`)).join('');
    updatePageCss();
    document.title = pageTitle(shown.length ? shown : docs);
    // saving each as PDF is for several documents
    for (const id of ['each', 'each2']) $(id).hidden = !multi || docs.length < 2;
    loadRates(docs);
  }

  // ---------------------------------------------------------------- export

  function download(name, data, type) {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  /** Lines and totals of the shown documents; numbers in the format of the interface language (spreadsheets). */
  function downloadCsv() {
    const docs = documents();
    if (!docs.length) return;
    download(E.fileName(pageTitle(docs)) + '.csv', E.toCsv(docs, D.csvLabels(docLang), D.decimalSeparator(I.lang())), 'text/csv;charset=utf-8');
    rememberMade(docs);
  }

  /** One ISDOC file per document, named by its date like its PDF (D.fileTitle). */
  function isdocFiles(docs) {
    const opts = { system: `${I.tIn('en', 'storeName')} ${version() || ''}`.trim(), locale: D.localeOf(docLang) };
    const used = new Set();
    return docs.map((d) => {
      const base = E.fileName(D.fileTitle(d, docLang));
      let name = base;
      for (let i = 2; used.has(name.toLowerCase()); i++) name = base + '-' + i;
      used.add(name.toLowerCase());
      return { name: name + '.isdoc', data: E.toIsdoc(d, opts) };
    });
  }

  /** ISDOC of the shown document, or a ZIP with one ISDOC per document. */
  function downloadIsdoc() {
    const docs = documents();
    if (!docs.length) return;
    if (docs.length === 1) download(E.fileName(pageTitle(docs)) + '.isdoc', isdocFiles(docs)[0].data, 'application/xml');
    else download(E.fileName(pageTitle(docs)) + '.zip', E.zip(isdocFiles(docs)), 'application/zip');
    rememberMade(docs);
  }

  /** The CSV of the shown documents and an ISDOC of each, in one ZIP file named by the period (invoices of a month). */
  function downloadAll() {
    const docs = documents();
    if (!docs.length) return;
    // the month ("2026-11"), quarter ("2026-Q4"), year ("2026") or period ("2026-11-01 - 2026-11-20") the panel loaded
    const period = draft && /^\d{4}(-\d{2}|-Q[1-4]|-\d{2}-\d{2} - \d{4}-\d{2}-\d{2})?$/.test(String(draft.period || '')) ? draft.period : '';
    const base = E.fileName(period ? `${docs[0].title} ${period}` : pageTitle(docs));
    const csv = { name: base + '.csv', data: E.toCsv(docs, D.csvLabels(docLang), D.decimalSeparator(I.lang())) };
    download(base + '.zip', E.zip([csv].concat(isdocFiles(docs))), 'application/zip');
    rememberMade(docs);
  }

  // ---------------------------------------------------------------- documents made

  // A printed (or only shown in the print window), saved or exported document is remembered by its orders, so the
  // invoices of a month show which payments already have one (A.markInvoiced), and a document keeps its number of
  // the own number series when it is made again. A number of the series is used up by the document it is printed on:
  // the next number moves past it. Kept in the browser only.
  let madeQueue = Promise.resolve();

  function rememberMade(docs) {
    if (!hasExt || !docs.length) return;
    const list = docs.map((d) => ({ type: d.type, orderIds: d.orders.map((o) => o.orderId), number: d.number }));
    const used = docs.filter((d) => d.series && d.number);
    madeQueue = madeQueue.then(async () => {
      const r = await chrome.storage.local.get([INVOICED_KEY, SERIES_KEY]);
      invoicedRecords = A.markInvoiced(r[INVOICED_KEY], list, todayIso());
      const next = Object.assign({}, objOf(objOf(r[SERIES_KEY]).next));
      for (const d of used) next[d.series.key] = Math.max(parseInt(next[d.series.key], 10) || 1, d.series.seq + 1);
      seriesNext = next;
      await chrome.storage.local.set(Object.assign({ [INVOICED_KEY]: invoicedRecords }, used.length ? { [SERIES_KEY]: { next } } : {}));
    }).catch(() => {});
  }

  // ---------------------------------------------------------------- save each as PDF

  // Several documents on one page: the print window opens for each of them in turn, with only that document on the
  // page and its name by date as the title (the name the print window offers for the PDF), so each is saved as a PDF
  // of its own. The page cannot tell a saved PDF from a closed print window: between two of them the bar at the bottom
  // can stop the rest (also Escape).
  const docKey = (d) => d.type + ':' + d.k;
  const sleep = (ms) => new Promise((resolve) => setTimeout(() => resolve(), ms));
  let eachTimer = null;

  /** Waits until this tab is in front and has the focus: after the print window, and the window that saves the PDF. */
  async function focusBack() {
    while (!(document.visibilityState === 'visible' && document.hasFocus())) await sleep(250);
  }

  /** Waits for the pictures of the page (logo, items), at most 5 seconds. */
  function imagesLoaded() {
    const waiting = [...document.querySelectorAll('#doc img')].filter((img) => !img.complete);
    return Promise.race([
      Promise.all(waiting.map((img) => new Promise((resolve) => {
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', resolve, { once: true });
      }))),
      sleep(5000),
    ]);
  }

  /** One document alone on the page in the print window; resolves when the print window is closed. */
  async function printAlone(d) {
    only = docKey(d);
    render();
    await imagesLoaded();
    await new Promise((resolve) => {
      window.addEventListener('afterprint', resolve, { once: true });
      window.print();
    });
  }

  /** The bar at the bottom: a text and the button for the state ('stop', 'go', 'close' or none). */
  function showEach(text, button) {
    clearTimeout(eachTimer);
    $('eachText').textContent = text;
    $('eachStop').hidden = button !== 'stop';
    $('eachGo').hidden = button !== 'go';
    $('eachFill').hidden = button !== 'customer';
    $('eachAnyway').hidden = button !== 'customer';
    $('eachClose').hidden = !['go', 'close', 'customer'].includes(button);
    $('eachBar').hidden = false;
    eachAsking = button === 'customer';
  }

  function setEachRunning(running) {
    for (const id of ['print', 'print2', 'each', 'each2']) $(id).disabled = running;
  }

  /** Prints the documents one after another; after Stop it goes on with the next one. */
  async function saveEach() {
    if (each && each.running) return;
    const docs = documents();
    if (docs.length < 2) {
      window.print();
      return;
    }
    // without the company the PDFs would have an empty customer: ask before the first print window
    if (!customerNamed() && !emptyCustomerOk) {
      showEach(I.t('inv.saveEachNoCustomer'), 'customer');
      return;
    }
    const keys = docs.map(docKey);
    if (!each || !each.stopped || each.keys.join() !== keys.join()) each = { keys, i: 0 };
    each.running = true;
    each.stopped = false;
    setEachRunning(true);
    const total = keys.length;
    try {
      while (each.i < total && !each.stopped) {
        await focusBack();
        if (each.stopped) break;
        const d = documents().find((x) => docKey(x) === each.keys[each.i]);
        showEach(I.t('inv.saveEachNow', { n: each.i + 1, total }), 'stop');
        if (d) {
          await printAlone(d);
          rememberMade([d]);
        }
        each.i++;
        if (each.i >= total || each.stopped) break;
        // the window that saves the PDF can open a moment after the print window closed
        await sleep(800);
        await focusBack();
        await sleep(900);
      }
    } finally {
      each.running = false;
      only = '';
      setEachRunning(false);
      render();
    }
    if (each.i >= total) {
      each = null;
      showEach(I.t('inv.saveEachDone', { done: total, total }), 'close');
      eachTimer = setTimeout(() => { $('eachBar').hidden = true; }, 6000);
    } else {
      showEach(I.t('inv.saveEachStopped', { done: each.i, total }), 'go');
    }
  }

  function stopEach() {
    if (!each || !each.running) return;
    each.stopped = true;
    showEach(I.t('inv.saveEachStopped', { done: each.i, total: each.keys.length }), '');
  }

  function closeEach() {
    clearTimeout(eachTimer);
    $('eachBar').hidden = true;
    eachAsking = false;
    if (each && !each.running) each = null;
  }

  render();

  // "CSV and ISDOC" of the invoices of a month: the download starts once, when the tab opens
  if (hasExt && draft && draft.exportOnOpen && draftKey !== 'alifa.draft') {
    draft.exportOnOpen = false;
    persist();
    downloadAll();
  }
  // "Save each as PDF" of the invoices of a month: the print windows start once, when the tab opens
  if (hasExt && draft && draft.printEach && draftKey !== 'alifa.draft') {
    draft.printEach = false;
    persist();
    saveEach();
  }
})();
