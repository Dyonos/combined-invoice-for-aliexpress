/*
 * Combined Invoice for AliExpress - the "My orders" page on AliExpress.
 * Adds a checkbox to every order; the bank amount is entered in the panel
 * and the selected orders are combined into one invoice. Texts are in the language from the settings (i18n.js).
 */
(() => {
  'use strict';
  if (window.__aliFakturaOrders) return;
  window.__aliFakturaOrders = true;

  const A = globalThis.AliFa;
  const I = globalThis.AliFaI18n;
  const S = globalThis.AliFaSettings;
  const R = globalThis.AliFaReceipts;
  const SEL_KEY = 'alifa.selection';
  // a company just filled in from the last order: the settings page says what to check (see fillFromOrder)
  const PREFILLED_KEY = 'alifa.prefilled';
  // order status in the language of AliExpress, not of the extension
  const SKIP_STATUS = /cancel|closed|to pay|awaiting payment|unpaid|zrušen|nezaplaten/i;
  // the invoices of a month look closer: an unpaid order is left out, a closed or cancelled one counts when its
  // receipt has a payment (it was paid and the money came back)
  const UNPAID = /to pay|awaiting payment|unpaid|nezaplaten/i;
  const CLOSED = /cancel|closed|zrušen/i;
  const MODES = ['payment', 'day', 'order'];

  const state = {
    selected: new Map(), // orderId -> { id, cents, currency, date, store, status }
    // orders added by number (AliExpress does not show them in the list); search by amount uses them too
    extra: new Map(),
    bankCents: null,
    bankDate: null, // "YYYY-MM-DD", search only on this day (and 1-3 days before it)
    // several payments at once: the pasted lines and one result per payment
    batchText: '',
    batch: [],
    // invoices for a month (or a period): the chosen period, the loaded orders and one row per invoice
    month: {
      pick: '', // "YYYY-MM" or "custom"; empty = the previous month
      from: '', // the dates of a custom period
      to: '',
      mode: 'payment', // one invoice per 'payment', 'day' or 'order'
      statement: '', // lines pasted from the bank statement (optional)
      open: false,
      loaded: null, // { from, to, period, custom, mode } of the loaded orders
      orders: {}, // id -> { id, date (of the payment), cents (paid by card), total, listCents, currency, store, status, refund, auto }
      rows: null, // [{ ids, on (make its invoice), credit (make its credit note) }], the oldest payment first
    },
    busy: false,
  };

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  const orders = (n) => I.plural(n, 'plural.orders');

  // ---------------------------------------------------------------- reading orders from the page

  function readOrder(el) {
    const link = el.querySelector('a[href*="orderId="]');
    const fromLink = link ? (link.getAttribute('href').match(/orderId=(\d+)/) || [])[1] : null;
    const info = el.querySelector('.order-item-header-right-info');
    const lines = info ? info.innerText.split('\n').map((s) => s.trim()).filter(Boolean) : [];
    const fromText = (lines.join(' ').match(/(\d{12,})/) || [])[1];
    const dateLine = lines.find((l) => /\d{4}/.test(l) && !/\d{12,}/.test(l)) || '';
    const dateRaw = dateLine.replace(/^[^:]*:\s*/, '');
    const totalEl = el.querySelector('.order-item-content-opt-price-total');
    const total = totalEl ? A.parseMoney(totalEl.textContent) : null;
    const storeEl = el.querySelector('.order-item-store-name');
    const statusEl = el.querySelector('.order-item-header-status-text');
    return {
      id: fromLink || fromText || null,
      cents: total ? total.cents : null,
      currency: total ? total.currency : null,
      date: A.parseDate(dateRaw),
      dateRaw,
      store: storeEl ? storeEl.textContent.trim() : '',
      status: statusEl ? statusEl.textContent.trim() : '',
    };
  }

  function orderElements() {
    return [...document.querySelectorAll('.order-item')];
  }

  // ---------------------------------------------------------------- selection

  function saveSelection() {
    try {
      sessionStorage.setItem(SEL_KEY, JSON.stringify({
        orders: [...state.selected.values()],
        extra: [...state.extra.values()],
        bankCents: state.bankCents,
        bankDate: state.bankDate,
      }));
    } catch (e) { /* private window etc. */ }
  }

  function restoreSelection() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(SEL_KEY) || 'null');
      if (!saved) return;
      for (const o of saved.orders || []) if (o && o.id) state.selected.set(o.id, o);
      for (const o of saved.extra || []) if (o && o.id) state.extra.set(o.id, o);
      if (Number.isInteger(saved.bankCents)) state.bankCents = saved.bankCents;
      if (/^\d{4}-\d{2}-\d{2}$/.test(saved.bankDate || '')) state.bankDate = saved.bankDate;
    } catch (e) { /* ignore a corrupted record */ }
  }

  function setSelected(order, on) {
    if (!order || !order.id) return;
    if (on) state.selected.set(order.id, order);
    else {
      state.selected.delete(order.id);
      state.extra.delete(order.id);
    }
    saveSelection();
    decorate();
    renderPanel();
  }

  // ---------------------------------------------------------------- checkboxes on orders

  // most common currency of the orders on the page, for the panel amounts
  let pageCurrency = null;

  function topCurrency(counts) {
    let best = null;
    for (const [c, n] of counts) if (!best || n > counts.get(best)) best = c;
    return best;
  }

  function decorate() {
    const counts = new Map();
    for (const el of orderElements()) {
      const order = readOrder(el);
      if (order.currency) counts.set(order.currency, (counts.get(order.currency) || 0) + 1);
      if (!order.id) continue;
      let pick = el.querySelector(':scope .alifa-pick');
      if (!pick) {
        pick = document.createElement('label');
        pick.className = 'alifa-pick';
        pick.innerHTML = '<input type="checkbox"><span></span>';
        pick.addEventListener('click', (e) => e.stopPropagation());
        pick.querySelector('input').addEventListener('change', (e) => {
          setSelected(readOrder(el), e.target.checked);
        });
        const header = el.querySelector('.order-item-header') || el;
        header.insertBefore(pick, header.firstChild);
        const one = document.createElement('button');
        one.type = 'button';
        one.className = 'alifa-one';
        one.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          quickInvoice(readOrder(el));
        });
        header.insertBefore(one, pick.nextSibling);
      }
      const label = I.t('pick.label');
      const span = pick.querySelector('span');
      if (span.textContent !== label) {
        span.textContent = label;
        pick.title = I.t('pick.title');
      }
      const one = el.querySelector(':scope .alifa-one');
      if (one && one.textContent !== I.t('pick.one')) {
        one.textContent = I.t('pick.one');
        one.title = I.t('pick.oneTitle');
      }
      pick.dataset.orderId = order.id;
      const on = state.selected.has(order.id);
      pick.querySelector('input').checked = on;
      el.classList.toggle('alifa-selected', on);
      if (on) state.selected.set(order.id, Object.assign({}, state.selected.get(order.id), order));
    }
    pageCurrency = topCurrency(counts) || pageCurrency;
  }

  // ---------------------------------------------------------------- panel

  let panel;
  let settings = null;

  /** Version from manifest.json: the panel shows whether the latest one is loaded. */
  function extVersion() {
    try {
      return chrome.runtime.getManifest().version;
    } catch (e) {
      return '?';
    }
  }

  function contextError(err) {
    return /Extension context invalidated/i.test(String(err && err.message))
      ? I.t('st.updated')
      : esc(err && err.message ? err.message : err);
  }

  // public feedback board: ideas, votes and problem reports without an account
  const FEEDBACK_URL = 'https://ingrep.featurebase.app';
  // errors the user can fix (sign in, robot check, wrong order number) get no "Report a problem" link
  const USER_ERRORS = new Set(['login', 'captcha', 'badId']);

  function reportLink() {
    return ` <a class="alifa-report" href="${FEEDBACK_URL}" target="_blank" rel="noopener">${esc(I.t('st.report'))}</a>`;
  }

  /** "Report a problem" link for a technical error; nothing for errors the user can fix or after an update. */
  function reportFor(err) {
    if (/Extension context invalidated/i.test(String(err && err.message))) return '';
    return err && USER_ERRORS.has(err.code) ? '' : reportLink();
  }

  async function loadSettings() {
    try {
      settings = await S.load();
    } catch (err) {
      settings = null;
    }
    I.setLang(settings && settings.lang);
  }

  function fillProfiles() {
    if (!panel || !settings) return;
    const sel = panel.querySelector('.alifa-profile');
    sel.innerHTML = settings.profiles
      .map((p) => `<option value="${esc(p.id)}">${esc(p.name || I.t('panel.noName'))}</option>`)
      .join('');
    sel.value = settings.profiles.some((p) => p.id === settings.profileId) ? settings.profileId : settings.profiles[0].id;
    // no company filled in yet (e.g. right after installation): point to Edit
    const named = settings.profiles.some((p) => String(p.name || '').trim());
    panel.querySelector('.alifa-setup').hidden = named;
    panel.querySelector('.alifa-edit-profiles').classList.toggle('alifa-primary', !named);
  }

  /**
   * "Take from last order": a company in the settings with the name and the address of the delivery of the newest
   * order on the page (the list starts with the newest). The address is read only on this click and the phone number
   * never. The settings open with the company and say to check the address (it can be a pickup point) and to add
   * the company ID, tax ID and VAT ID.
   */
  async function fillFromOrder() {
    if (!settings) return;
    const paid = domOrders();
    const list = (paid.length ? paid : pageOrders()).slice(0, 3);
    if (!list.length) return setStatus(esc(I.t('st.fromOrderNone')), 'bad');
    const btn = panel.querySelector('.alifa-from-order');
    btn.disabled = true;
    setStatus(esc(I.t('st.fromOrderLoading')), '');
    try {
      let profile = null;
      for (const o of list) {
        const p = A.profileFromAddress(await R.fetchAddress(o.id), settings.invoiceLang || 'en');
        if (p.name || p.street) {
          profile = p;
          break;
        }
      }
      if (!profile) return setStatus(esc(I.t('st.fromOrderEmpty')), 'bad');
      // the settings as they are now; the empty company of a new installation is replaced, any other one stays
      settings = await S.load();
      const empty = (p) => !p.logo && ['name', 'street', 'city', 'country', 'ico', 'dic', 'icdph'].every((k) => !String(p[k] || '').trim());
      const added = Object.assign({ id: 'p' + Date.now().toString(36) }, profile, { ico: '', dic: '', icdph: '' });
      settings.profiles = settings.profiles.filter((p) => !empty(p)).concat(added);
      settings.profileId = added.id;
      await S.save(settings);
      // the settings page shows what to check for this company
      await chrome.storage.local.set({ [PREFILLED_KEY]: { id: added.id, at: Date.now() } });
      fillProfiles();
      setStatus(esc(I.t('st.fromOrderDone', { name: added.name || added.street })), 'warn');
      await chrome.runtime.sendMessage({ type: 'alifa-open-options' });
    } catch (err) {
      setStatus(contextError(err) + reportFor(err), 'bad');
    } finally {
      btn.disabled = false;
    }
  }

  function buildPanel() {
    const collapsed = panel && panel.classList.contains('alifa-collapsed');
    const batchOpen = !!(panel && panel.querySelector('.alifa-batch[open]'));
    const status = panel ? panel.querySelector('.alifa-status') : null;
    const statusHtml = status ? status.innerHTML : '';
    const statusClass = status ? status.className : 'alifa-status';
    if (panel) panel.remove();
    // invoices of a month: one per payment (the default), per day or per order
    const modeOptions = [['payment', 'month.perPayment'], ['day', 'batch.perDay'], ['order', 'batch.perOrder']]
      .map(([v, key]) => `<option value="${v}">${esc(capital(I.t(key)))}</option>`).join('');
    panel = document.createElement('div');
    panel.id = 'alifa-panel';
    panel.innerHTML = `
      <div class="alifa-head">
        <span class="alifa-logo">${esc(I.t('brand'))} <span class="alifa-ver" title="${esc(I.t('versionTitle'))}">v${esc(extVersion())}</span></span>
        <span class="alifa-head-right">
          <select class="alifa-lang" title="${esc(I.t('panel.language'))}" aria-label="${esc(I.t('panel.language'))}">${I.langOptions(I.lang())}</select>
          <button type="button" class="alifa-toggle" title="${esc(I.t('panel.toggle'))}">${collapsed ? '▸' : '▾'}</button>
        </span>
      </div>
      <div class="alifa-body">
        <div class="alifa-field">
          <span>${esc(I.t('panel.invoiceTo'))}</span>
          <span class="alifa-profile-row">
            <select class="alifa-profile" aria-label="${esc(I.t('panel.invoiceToAria'))}"></select>
            <button type="button" class="alifa-btn alifa-edit-profiles" title="${esc(I.t('panel.editTitle'))}">${esc(I.t('panel.edit'))}</button>
          </span>
          <span class="alifa-setup" hidden><span>${esc(I.t('panel.setupHint'))}</span>
            <button type="button" class="alifa-btn alifa-from-order" title="${esc(I.t('panel.fromOrderTitle'))}">${esc(I.t('panel.fromOrder'))}</button></span>
        </div>
        <label class="alifa-bank-row">
          <span>${esc(I.t('panel.bankAmount'))}</span>
          <span class="alifa-bank-input"><input type="text" inputmode="decimal" class="alifa-bank" placeholder="${esc(I.t('panel.amountPlaceholder'))}"> <span class="alifa-cur">€</span></span>
        </label>
        <label class="alifa-bank-row">
          <span>${esc(I.t('panel.paymentDate'))} <span class="alifa-muted">${esc(I.t('panel.optional'))}</span></span>
          <span class="alifa-bank-input"><input type="date" class="alifa-date"><button type="button" class="alifa-date-clear" title="${esc(I.t('panel.anyDayTitle'))}">×</button></span>
        </label>
        <button type="button" class="alifa-btn alifa-find">${esc(I.t('panel.find'))}</button>
        <div class="alifa-sum"></div>
        <ul class="alifa-list"></ul>
        <div class="alifa-field">
          <span>${esc(I.t('panel.missing'))} <span class="alifa-muted">${esc(I.t('panel.missingHint'))}</span></span>
          <span class="alifa-profile-row">
            <input type="text" class="alifa-add-id" inputmode="numeric" placeholder="1234567890123456">
            <button type="button" class="alifa-btn alifa-add">${esc(I.t('panel.add'))}</button>
          </span>
        </div>
        <div class="alifa-actions">
          <button type="button" class="alifa-btn alifa-primary alifa-create">${esc(I.t('panel.create'))}</button>
          <button type="button" class="alifa-btn alifa-clear">${esc(I.t('panel.clear'))}</button>
        </div>
        <details class="alifa-month"${state.month.open || state.month.rows ? ' open' : ''}>
          <summary>${esc(I.t('month.title'))}</summary>
          <div class="alifa-month-body">
            <span class="alifa-range-row">
              <select class="alifa-month-pick" title="${esc(I.t('month.pickTitle'))}" aria-label="${esc(I.t('month.pickTitle'))}">${monthOptions()}</select>
              <button type="button" class="alifa-btn alifa-month-load">${esc(I.t('month.load'))}</button>
            </span>
            <span class="alifa-range-row alifa-month-custom"${state.month.pick === 'custom' ? '' : ' hidden'}><input type="date" class="alifa-range-from" title="${esc(I.t('batch.from'))}" aria-label="${esc(I.t('batch.from'))}"> - <input type="date" class="alifa-range-to" title="${esc(I.t('batch.to'))}" aria-label="${esc(I.t('batch.to'))}"></span>
            <span class="alifa-range-row"><select class="alifa-month-mode" title="${esc(I.t('month.modeTitle'))}" aria-label="${esc(I.t('month.modeTitle'))}">${modeOptions}</select></span>
            <details class="alifa-month-bank"${state.month.statement ? ' open' : ''}>
              <summary>${esc(I.t('month.bankTitle'))}</summary>
              <textarea class="alifa-batch-input alifa-month-statement" rows="3" spellcheck="false" placeholder="${esc(I.t('batch.example'))}"></textarea>
              <span class="alifa-muted">${esc(I.t('month.bankHint'))}</span>
            </details>
            <div class="alifa-month-status" role="status"></div>
            <div class="alifa-month-run"${monthRun ? '' : ' hidden'}><progress class="alifa-month-bar" max="1" aria-label="${esc(I.t('month.progress'))}"></progress><button type="button" class="alifa-btn alifa-month-stop">${esc(I.t('inv.saveEachStop'))}</button></div>
            <ul class="alifa-month-list"></ul>
            <div class="alifa-month-foot" hidden>
              <div class="alifa-month-total"><span class="alifa-month-docs"></span><span class="alifa-month-sum"></span></div>
              <div class="alifa-month-out">
                <button type="button" class="alifa-btn alifa-primary alifa-month-each" title="${esc(I.t('inv.saveEachTitle'))}">${esc(I.t('inv.saveEach'))}</button>
                <button type="button" class="alifa-btn alifa-month-pdf" title="${esc(I.t('batch.createOneTitle'))}">${esc(I.t('batch.createOne'))}</button>
                <button type="button" class="alifa-btn alifa-month-export" title="${esc(I.t('month.exportTitle'))}"></button>
              </div>
            </div>
          </div>
        </details>
        <details class="alifa-batch"${batchOpen || state.batch.length ? ' open' : ''}>
          <summary>${esc(I.t('batch.title'))}</summary>
          <div class="alifa-batch-body">
            <span class="alifa-muted">${esc(I.t('batch.hint', { example: I.t('batch.example') }))}</span>
            <textarea class="alifa-batch-input" rows="4" spellcheck="false" placeholder="${esc(I.t('batch.example'))}"></textarea>
            <button type="button" class="alifa-btn alifa-batch-find">${esc(I.t('batch.find'))}</button>
            <ul class="alifa-batch-list"></ul>
            <button type="button" class="alifa-btn alifa-primary alifa-batch-all" hidden>${esc(I.t('batch.createAll'))}</button>
            <button type="button" class="alifa-btn alifa-batch-one" title="${esc(I.t('batch.createOneTitle'))}" hidden>${esc(I.t('batch.createOne'))}</button>
          </div>
        </details>
        <div class="${esc(statusClass)}" role="status">${statusHtml}</div>
        <a class="alifa-feedback" href="${FEEDBACK_URL}" target="_blank" rel="noopener" title="${esc(I.t('feedbackTitle'))}">${esc(I.t('feedback'))}</a>
      </div>`;
    if (collapsed) panel.classList.add('alifa-collapsed');
    document.body.appendChild(panel);

    const bank = panel.querySelector('.alifa-bank');
    if (state.bankCents !== null) {
      bank.value = I.amount(state.bankCents);
    }
    bank.addEventListener('input', () => {
      const m = A.parseMoney(bank.value);
      state.bankCents = m && m.cents > 0 ? m.cents : null;
      saveSelection();
      renderPanel();
    });
    bank.addEventListener('keydown', (e) => { if (e.key === 'Enter') findByAmount(); });
    const date = panel.querySelector('.alifa-date');
    if (state.bankDate) date.value = state.bankDate;
    date.addEventListener('change', () => {
      state.bankDate = /^\d{4}-\d{2}-\d{2}$/.test(date.value) ? date.value : null;
      saveSelection();
    });
    panel.querySelector('.alifa-date-clear').addEventListener('click', () => {
      date.value = '';
      state.bankDate = null;
      saveSelection();
    });
    panel.querySelector('.alifa-lang').addEventListener('change', async (e) => {
      I.setLang(e.target.value);
      if (settings) {
        settings.lang = I.lang();
        try {
          await S.save(settings);
        } catch (err) {
          setStatus(contextError(err) + reportFor(err), 'bad');
        }
      }
      refreshLanguage();
    });
    panel.querySelector('.alifa-profile').addEventListener('change', async (e) => {
      if (!settings) return;
      settings.profileId = e.target.value;
      try {
        await S.save(settings);
      } catch (err) {
        setStatus(contextError(err) + reportFor(err), 'bad');
      }
    });
    panel.querySelector('.alifa-edit-profiles').addEventListener('click', async () => {
      try {
        await chrome.runtime.sendMessage({ type: 'alifa-open-options' });
      } catch (err) {
        setStatus(contextError(err) + reportFor(err), 'bad');
      }
    });
    panel.querySelector('.alifa-from-order').addEventListener('click', fillFromOrder);
    panel.querySelector('.alifa-find').addEventListener('click', findByAmount);
    panel.querySelector('.alifa-add').addEventListener('click', addById);
    panel.querySelector('.alifa-add-id').addEventListener('keydown', (e) => { if (e.key === 'Enter') addById(); });
    panel.querySelector('.alifa-create').addEventListener('click', createInvoice);
    panel.querySelector('.alifa-clear').addEventListener('click', () => {
      state.selected.clear();
      state.extra.clear();
      saveSelection();
      decorate();
      setStatus('');
      renderPanel();
    });
    panel.querySelector('.alifa-toggle').addEventListener('click', () => {
      panel.classList.toggle('alifa-collapsed');
      panel.querySelector('.alifa-toggle').textContent = panel.classList.contains('alifa-collapsed') ? '▸' : '▾';
    });
    panel.querySelector('.alifa-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove]');
      if (btn) setSelected({ id: btn.dataset.remove }, false);
    });
    const batchInput = panel.querySelector('.alifa-batch-input');
    batchInput.value = state.batchText;
    batchInput.addEventListener('input', () => {
      state.batchText = batchInput.value;
      saveBatch();
    });
    panel.querySelector('.alifa-batch-find').addEventListener('click', findBatch);
    panel.querySelector('.alifa-batch-all').addEventListener('click', () => createBatch(readyIndexes()));
    panel.querySelector('.alifa-batch-one').addEventListener('click', () => createCombined(readyIndexes()));
    panel.querySelector('.alifa-batch-list').addEventListener('click', (e) => {
      const select = e.target.closest('[data-batch-select]');
      if (select) selectBatch(Number(select.dataset.batchSelect));
      const make = e.target.closest('[data-batch-create]');
      if (make) createBatch([Number(make.dataset.batchCreate)]);
    });
    wireMonth();
    fillProfiles();
  }

  /** After a language change: rebuild the panel and the order checkboxes in the new language. */
  function refreshLanguage() {
    buildPanel();
    decorate();
    renderPanel();
  }

  function selectedSum() {
    let cents = 0;
    let unknown = 0;
    for (const o of state.selected.values()) {
      if (Number.isInteger(o.cents)) cents += o.cents;
      else unknown++;
    }
    return { cents, unknown };
  }

  /** Currency of the panel amounts: the most common one among the selected orders, otherwise on the page. */
  function panelCurrency() {
    const counts = new Map();
    for (const o of state.selected.values()) if (o.currency) counts.set(o.currency, (counts.get(o.currency) || 0) + 1);
    return topCurrency(counts) || pageCurrency || 'EUR';
  }

  function renderPanel() {
    if (!panel) return;
    const n = state.selected.size;
    const { cents, unknown } = selectedSum();
    const cur = panelCurrency();
    panel.querySelector('.alifa-cur').textContent = I.currencySymbol(cur);
    const sumEl = panel.querySelector('.alifa-sum');
    let html = n
      ? I.t('sum.selected', { orders: `<b>${esc(orders(n))}</b>`, amount: `<b>${esc(I.money(cents, cur))}</b>` })
      : esc(I.t('sum.empty'));
    if (unknown) html += `<div class="alifa-warn">${esc(I.t('sum.unknown'))}</div>`;
    if (n && state.bankCents !== null) {
      const diff = state.bankCents - cents;
      if (diff === 0) html += `<div class="alifa-ok">${esc(I.t('sum.match'))}</div>`;
      else html += `<div class="alifa-bad">${esc(I.t(diff > 0 ? 'sum.missing' : 'sum.extra', { amount: I.money(Math.abs(diff), cur) }))}</div>`;
    }
    sumEl.innerHTML = html;

    const list = panel.querySelector('.alifa-list');
    const items = [...state.selected.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.id.localeCompare(b.id));
    list.innerHTML = items.map((o) => {
      const extra = state.extra.get(o.id);
      const mark = extra ? ` <i>${esc(I.t(extra.auto ? 'list.wasMissing' : 'list.byNumber'))}</i>` : '';
      return `
      <li><span class="alifa-li-main">${esc(o.date ? I.date(o.date) : o.dateRaw || '')} · ${esc(o.store || o.id)}${mark}</span>
      <span class="alifa-li-sum">${Number.isInteger(o.cents) ? esc(I.money(o.cents, o.currency)) : '?'}</span>
      <button type="button" data-remove="${esc(o.id)}" title="${esc(I.t('list.removeTitle'))}">×</button></li>`;
    }).join('');

    panel.querySelector('.alifa-create').disabled = !n || state.busy;
    panel.querySelector('.alifa-find').disabled = state.busy;
    panel.querySelector('.alifa-add').disabled = state.busy;
    renderMonth();
    renderBatch();
  }

  function setStatus(text, kind) {
    if (!panel) return;
    const el = panel.querySelector('.alifa-status');
    el.className = 'alifa-status' + (kind ? ' alifa-' + kind : '');
    el.innerHTML = text;
  }

  // ---------------------------------------------------------------- search by amount

  // How many times at most the extension clicks "View orders" by itself (10 orders each).
  const MAX_LOADS = 25; // without a date: about 250 orders
  const MAX_LOADS_DATE = 80; // with a date it stops as soon as it passes it, so it can go further back
  // The posting date on the bank statement is often 1-3 days after the purchase.
  const DATE_LOOKBACK = 3;

  /** Orders loaded on the page (without cancelled and unpaid ones). */
  function domOrders() {
    return orderElements().map(readOrder)
      .filter((o) => o.id && Number.isInteger(o.cents) && !SKIP_STATUS.test(o.status));
  }

  /** Candidates for search by amount: loaded orders + orders added by number. */
  function loadedOrders() {
    const list = domOrders();
    for (const o of state.extra.values()) {
      if (Number.isInteger(o.cents) && !list.some((x) => x.id === o.id)) list.push(o);
    }
    return list;
  }

  /** Adds an order by its number (e.g. from the confirmation e-mail), even if AliExpress does not show it in the list. */
  async function addById() {
    const input = panel.querySelector('.alifa-add-id');
    const id = (input.value.match(/\d{10,25}/) || [])[0];
    if (!id) {
      setStatus(esc(I.t('st.enterId')), 'bad');
      return;
    }
    if (state.busy) return;
    const inList = domOrders().find((o) => o.id === id);
    if (inList) {
      input.value = '';
      setSelected(inList, true);
      setStatus(esc(I.t('st.idInList', { id })), 'ok');
      return;
    }
    state.busy = true;
    renderPanel();
    setStatus(esc(I.t('st.loadingOrder', { id })));
    try {
      const o = A.normalizeReceipt(await R.fetchReceipt(id), id);
      const entry = {
        id: o.orderId || id,
        cents: o.totalCents,
        currency: o.currency,
        date: o.paidDate || o.orderDate,
        dateRaw: o.paidOn || o.orderTime,
        store: o.sellers.join(', '),
        status: '',
      };
      state.extra.set(entry.id, entry);
      state.selected.set(entry.id, entry);
      saveSelection();
      input.value = '';
      setStatus(esc(I.t('st.addedById', {
        id: entry.id,
        store: entry.store || 'AliExpress',
        date: I.date(entry.date) || entry.dateRaw,
        amount: I.money(entry.cents, entry.currency),
      })), 'ok');
    } catch (e) {
      setStatus(esc(I.t('st.addFailed', { id, error: '' })) + contextError(e) + reportFor(e), 'bad');
    } finally {
      state.busy = false;
      decorate();
      renderPanel();
    }
  }

  function moreButton() {
    const wrap = document.querySelector('.order-more');
    const btn = wrap && (wrap.querySelector('button') || wrap);
    if (!btn || btn.disabled || btn.offsetParent === null) return null;
    return btn;
  }

  function waitFor(check, timeoutMs) {
    return new Promise((resolve) => {
      const started = Date.now();
      (function tick() {
        if (check()) return resolve(true);
        if (Date.now() - started > timeoutMs) return resolve(false);
        setTimeout(() => tick(), 250);
      })();
    });
  }

  /** Clicks "View orders" and waits for more orders: 'ok' | 'end' (no more) | 'stuck'. */
  async function loadMore() {
    const more = moreButton();
    if (!more) return 'end';
    const before = orderElements().length;
    more.click();
    if (!(await waitFor(() => orderElements().length > before, 15000))) return 'stuck';
    await sleep(500); // let the amounts of the new orders render
    decorate();
    return 'ok';
  }

  function oldestDate(list) {
    return list.reduce((min, o) => (o.date && (!min || o.date < min) ? o.date : min), null);
  }

  function searchedText(list) {
    const dates = list.map((o) => o.date).filter(Boolean).sort();
    if (!dates.length) return orders(list.length);
    if (dates[0] === dates[dates.length - 1]) return `${orders(list.length)} (${I.date(dates[0])})`;
    return I.t('st.searchedRange', { orders: orders(list.length), from: I.date(dates[0]), to: I.date(dates[dates.length - 1]) });
  }

  function selectFound(found, list, back, added) {
    state.selected.clear();
    for (const id of found.ids) {
      const o = list.find((x) => x.id === id);
      if (o) state.selected.set(id, o);
    }
    saveSelection();
    decorate();
    renderPanel();
    const first = orderElements().find((el) => el.classList.contains('alifa-selected'));
    if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
    let msg = I.t('st.found', {
      orders: orders(found.ids.length),
      from: found.date ? I.t('st.fromDate', { date: I.date(found.date) }) : '',
      days: back ? ` (${I.plural(back, 'plural.daysBefore')})` : '',
    });
    if (added) msg += I.t('st.skippedAdded', { n: added });
    if (found.ambiguous) msg += I.t('st.ambiguous');
    setStatus(esc(msg), found.ambiguous || back || added ? 'warn' : 'ok');
  }

  // Orders from one checkout have consecutive numbers (A.CHECKOUT_STEP apart). AliExpress pages them unstably in the
  // list and skips some.
  const MAX_PROBES = 24;
  const MAX_PROBES_MONTH = 80;
  // receipts loaded for the invoices of a month, also those of orders found next to a checkout (id -> receipt)
  const receiptCache = new Map();

  /**
   * Fills in orders from the given days that AliExpress skipped in the list: tries the receipts of the neighbouring
   * order numbers (one checkout step before and after) of the orders of each day. The orders found are added to the
   * orders added by number, marked as missing from the list, and returned; their receipts are kept.
   * opts: { orders: to start from (the loaded ones by default), known: IDs not to try, max: receipts to try at most,
   * stop(): true to end early (opts.stoppedAt is then the day it got to), onDay(day, index): a new day begins }
   */
  async function probeSiblings(days, progress, opts) {
    const o = opts || {};
    const start = o.orders || loadedOrders();
    const max = o.max || MAX_PROBES;
    const known = new Set((o.known || []).concat(loadedOrders().map((x) => x.id), start.map((x) => x.id)));
    const tried = new Set();
    const found = [];
    let probes = 0;
    scan: for (const [index, day] of days.entries()) {
      if (o.onDay) o.onDay(day, index);
      const queue = start.filter((x) => x.date === day && /^\d+$/.test(x.id)).map((x) => x.id);
      while (queue.length && probes < max) {
        const base = BigInt(queue.shift());
        for (const cand of [base - A.CHECKOUT_STEP, base + A.CHECKOUT_STEP]) {
          const id = cand.toString();
          if (known.has(id) || tried.has(id) || probes >= max) continue;
          if (o.stop && o.stop()) {
            o.stoppedAt = day;
            break scan;
          }
          tried.add(id);
          probes++;
          progress(I.t('st.probing', { date: I.date(day), n: probes }));
          let raw = null;
          let n = null;
          try {
            raw = await R.fetchReceipt(id);
            n = A.normalizeReceipt(raw, id);
          } catch (e) {
            n = null; // no such order, or it is not yours
          }
          await sleep(250);
          if (!n || !Number.isInteger(n.totalCents) || (n.paidDate || n.orderDate) !== day) continue;
          receiptCache.set(id, raw);
          const entry = {
            id,
            cents: n.totalCents,
            currency: n.currency,
            date: day,
            dateRaw: n.paidOn || n.orderTime,
            store: n.sellers.join(', '),
            status: '',
            auto: true,
          };
          state.extra.set(id, entry);
          known.add(id);
          queue.push(id);
          found.push(entry);
        }
      }
    }
    if (found.length) {
      saveSelection();
      renderPanel();
    }
    return found;
  }

  /**
   * Searches the orders of one payment (amount in cents, optional date "YYYY-MM-DD"). Loads older orders and fills in
   * orders that AliExpress skipped in the list when needed, but does not change the selection.
   * exclude: ids already used for other payments; progress(text): status while searching.
   * Returns { found, list, back, added } or { error, ... } (see searchErrorText).
   */
  async function searchPayment(cents, day, exclude, progress) {
    const usable = () => loadedOrders().filter((o) => !exclude.has(o.id));
    if (day) {
      const days = [];
      for (let back = 0; back <= DATE_LOOKBACK; back++) days.push(A.addDays(day, -back));
      const lastDay = days[days.length - 1];
      let added = 0;
      let probed = false;
      for (let loads = 0; ; loads++) {
        const list = usable();
        // orders are newest first, so once orders from an older day are loaded, the newer days are complete
        for (let back = 0; back < days.length; back++) {
          const found = A.findOrdersForAmount(list.filter((o) => o.date === days[back]), cents, { sameDayOnly: true });
          if (found) return { found, list, back, added };
        }
        const oldest = oldestDate(domOrders()); // page orders only, orders added by number do not move the loading
        if (!(oldest && oldest < lastDay)) {
          if (loads >= MAX_LOADS_DATE) return { error: 'loadLimitDate', oldest };
          progress(I.t('st.loadingToDate', { date: I.date(day), oldest: oldest ? I.date(oldest) : '?' }));
          const res = await loadMore();
          if (res === 'stuck') return { error: 'stuck' };
          if (res === 'ok') continue;
        }
        // the days around the date are loaded and the sum does not match: fill in orders that AliExpress skipped in the list
        if (!probed) {
          probed = true;
          added = (await probeSiblings(days.filter((d) => list.some((o) => o.date === d)), progress)).length;
          if (added) continue;
        }
        const inWindow = usable().filter((o) => o.date && o.date >= lastDay && o.date <= day).length;
        return { error: inWindow ? 'notFoundDate' : 'noOrdersDate', inWindow };
      }
    }
    for (let loads = 0; ; loads++) {
      const list = usable();
      const found = A.findOrdersForAmount(list, cents, { sameDayOnly: true });
      if (found) return { found, list, back: 0, added: 0 };
      if (loads >= MAX_LOADS) return { error: 'limitAny', list };
      progress(I.t('st.searched', { searched: searchedText(list) }));
      const res = await loadMore();
      if (res === 'end') return { error: 'allSearched', list };
      if (res === 'stuck') return { error: 'stuckSearched', list };
    }
  }

  /** Message for a search that found nothing (an error of searchPayment), in the interface language. */
  function searchErrorText(r, day, amount) {
    switch (r.error) {
      case 'loadLimitDate': return I.t('st.loadLimitDate', { oldest: I.date(r.oldest), date: I.date(day) });
      case 'stuck': return I.t('st.stuck');
      case 'notFoundDate': return I.t('st.notFoundDate', { date: I.date(day), k: DATE_LOOKBACK, orders: orders(r.inWindow), amount });
      case 'noOrdersDate': return I.t('st.noOrdersDate', { date: I.date(day), k: DATE_LOOKBACK });
      case 'limitAny': return I.t('st.limitAny', { searched: searchedText(r.list), amount });
      case 'allSearched': return I.t('st.allSearched', { searched: searchedText(r.list), amount });
      default: return I.t('st.stuckSearched', { searched: searchedText(r.list || []) });
    }
  }

  /**
   * Looks for orders from one day whose sum = the bank amount. If none are found among the loaded ones,
   * it loads older ones by itself (the "View orders" button on the page) and searches again.
   */
  async function findByAmount() {
    if (state.bankCents === null) {
      setStatus(esc(I.t('st.enterAmount')), 'bad');
      return;
    }
    if (state.busy) return;
    state.busy = true;
    renderPanel();
    try {
      const r = await searchPayment(state.bankCents, state.bankDate, new Set(), (text) => setStatus(esc(text)));
      if (r.found) selectFound(r.found, r.list, r.back, r.added);
      else setStatus(esc(searchErrorText(r, state.bankDate, I.money(state.bankCents, panelCurrency()))), 'bad');
    } finally {
      state.busy = false;
      renderPanel();
    }
  }

  // ---------------------------------------------------------------- several payments at once

  const BATCH_KEY = 'alifa.batch';

  function saveBatch() {
    try {
      sessionStorage.setItem(BATCH_KEY, JSON.stringify({ text: state.batchText, items: state.batch }));
    } catch (e) { /* private window etc. */ }
  }

  function restoreBatch() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(BATCH_KEY) || 'null');
      if (!saved) return;
      state.batchText = String(saved.text || '');
      state.batch = Array.isArray(saved.items) ? saved.items.filter((b) => b && typeof b === 'object') : [];
      for (const b of state.batch) {
        if (!Array.isArray(b.orders)) b.orders = [];
        if (b.status === 'searching') b.status = 'pending'; // a search interrupted by a reload
      }
    } catch (e) { /* ignore a corrupted record */ }
  }

  const hasOrders = (b) => b.orders.length > 0 && b.status !== 'notFound';

  /** Payments of the batch whose orders were found and whose invoices were not created yet. */
  function readyIndexes() {
    return state.batch.map((b, i) => (b.status === 'found' || b.status === 'ambiguous' ? i : -1)).filter((i) => i >= 0);
  }

  function batchResult(b) {
    if (b.status === 'noAmount') return I.t('batch.noAmount');
    if (b.status === 'searching') return I.t('batch.searching');
    if (b.status === 'notFound') return I.t('batch.notFound');
    if (!hasOrders(b)) return '';
    const text = I.t('batch.found', { orders: orders(b.orders.length), date: I.date(b.foundDate) });
    if (b.status === 'ambiguous') return text + ', ' + I.t('batch.ambiguous');
    if (b.status === 'opened') return text + ', ' + I.t('batch.opened');
    return text;
  }

  function renderBatch() {
    if (!panel) return;
    const list = panel.querySelector('.alifa-batch-list');
    const cur = panelCurrency();
    list.innerHTML = state.batch.map((b, i) => {
      const cls = b.status === 'notFound' || b.status === 'noAmount' ? 'bad' : b.status === 'ambiguous' ? 'warn' : hasOrders(b) ? 'ok' : 'new';
      const head = [b.date ? I.date(b.date) : '', b.cents ? I.money(b.cents, cur) : ''].filter(Boolean).join(' · ') || b.line;
      const buttons = hasOrders(b)
        ? `<span class="alifa-b-btns"><button type="button" class="alifa-btn" data-batch-select="${i}" title="${esc(I.t('batch.selectTitle'))}">${esc(I.t('batch.select'))}</button>` +
          `<button type="button" class="alifa-btn" data-batch-create="${i}" title="${esc(I.t('batch.createTitle'))}">${esc(I.t('batch.create'))}</button></span>`
        : '';
      return `<li class="alifa-b-${cls}" title="${esc(b.error || b.line)}"><span class="alifa-b-head">${esc(head)}</span>` +
        `<span class="alifa-b-res">${esc(batchResult(b))}</span>${buttons}</li>`;
    }).join('');
    const ready = readyIndexes().length;
    const all = panel.querySelector('.alifa-batch-all');
    all.hidden = !ready;
    all.disabled = state.busy;
    const one = panel.querySelector('.alifa-batch-one');
    one.hidden = ready < 2;
    one.disabled = state.busy;
    panel.querySelector('.alifa-batch-find').disabled = state.busy;
    for (const btn of list.querySelectorAll('button')) btn.disabled = state.busy;
  }

  /** Finds the orders of every pasted payment; each order is used for one payment only. */
  async function findBatch() {
    if (state.busy) return;
    state.batchText = panel.querySelector('.alifa-batch-input').value;
    state.batch = A.parsePayments(state.batchText).map((p) => Object.assign(p, { status: p.cents ? 'pending' : 'noAmount', orders: [] }));
    saveBatch();
    renderBatch();
    // newest payments first: the order list loads from the newest orders
    const queue = state.batch.filter((b) => b.status === 'pending')
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    if (!queue.length) {
      setStatus(esc(I.t('batch.empty')), 'bad');
      return;
    }
    state.busy = true;
    renderPanel();
    const used = new Set();
    try {
      for (let i = 0; i < queue.length; i++) {
        const b = queue[i];
        b.status = 'searching';
        renderBatch();
        const prefix = I.t('batch.progress', { i: i + 1, n: queue.length }) + ' ';
        const r = await searchPayment(b.cents, b.date, used, (text) => setStatus(esc(prefix + text)));
        if (r.found) {
          b.orders = r.found.ids.map((id) => r.list.find((o) => o.id === id)).filter(Boolean)
            .map((o) => ({ id: o.id, cents: o.cents, currency: o.currency, date: o.date, dateRaw: o.dateRaw, store: o.store, status: o.status }));
          b.foundDate = r.found.date || (b.orders[0] && b.orders[0].date) || null;
          b.status = r.found.ambiguous ? 'ambiguous' : 'found';
          b.error = '';
          for (const o of b.orders) used.add(o.id);
        } else {
          b.status = 'notFound';
          b.error = searchErrorText(r, b.date, I.money(b.cents, panelCurrency()));
        }
        saveBatch();
        renderBatch();
      }
      const found = state.batch.filter(hasOrders).length;
      setStatus(esc(I.t('batch.summary', { found, n: state.batch.length })), found === state.batch.length ? 'ok' : 'warn');
    } finally {
      state.busy = false;
      renderPanel();
    }
  }

  /** Ticks the orders of one payment on the page to check them, and fills in its amount and date. */
  function selectBatch(i) {
    const b = state.batch[i];
    if (!b || !hasOrders(b) || state.busy) return;
    state.selected.clear();
    for (const o of b.orders) state.selected.set(o.id, o);
    state.bankCents = b.cents;
    state.bankDate = b.date || null;
    panel.querySelector('.alifa-bank').value = I.amount(b.cents);
    panel.querySelector('.alifa-date').value = b.date || '';
    saveSelection();
    decorate();
    renderPanel();
    const first = orderElements().find((el) => el.classList.contains('alifa-selected'));
    if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // ---------------------------------------------------------------- receipts and invoice

  const sleep = (ms) => new Promise((r) => setTimeout(() => r(), ms));

  /** Loads the receipts of the orders; returns null after showing the ones that could not be loaded. */
  async function loadReceipts(list, prefix) {
    const receipts = [];
    const failed = [];
    for (let i = 0; i < list.length; i++) {
      setStatus(esc(prefix + I.t('st.loadingReceipt', { i: i + 1, n: list.length })));
      try {
        receipts.push(await R.fetchReceipt(list[i].id));
      } catch (e) {
        failed.push({ order: list[i], error: e.message, code: e.code || null });
      }
      if (i < list.length - 1) await sleep(300);
    }
    if (failed.length) {
      setStatus(failedHtml(failed, prefix), 'bad');
      return null;
    }
    return receipts;
  }

  /**
   * The receipts that could not be loaded ([{ order, error, code }]), with "Report a problem" for technical errors
   * and an optional sentence after the list.
   */
  function failedHtml(failed, prefix, after) {
    const report = failed.every((f) => USER_ERRORS.has(f.code)) ? '' : reportLink();
    return esc(prefix + I.t('st.loadFailed')) + '<br>' + failed.map((f) => `${esc(f.order.store || f.order.id)}: ${esc(f.error)}`).join('<br>') +
      (after ? '<br>' + esc(after) : '') + report;
  }

  /** Data of one invoice for the invoice page: receipts, bank amount, and the amounts and statuses from the list. */
  function invoiceData(list, bankCents, receipts) {
    return {
      bankCents,
      receipts,
      listTotals: Object.fromEntries(list.map((o) => [o.id, o.cents])),
      listStatus: Object.fromEntries(list.map((o) => [o.id, o.status || ''])),
    };
  }

  /**
   * Loads the receipts of the orders, stores them as a draft and opens the invoice page in a new tab
   * (in the background for several payments). Returns false when a receipt could not be loaded.
   */
  async function openInvoice(list, bankCents, prefix, background) {
    const receipts = await loadReceipts(list, prefix);
    if (!receipts) return false;
    await R.openDraft(Object.assign({ createdAt: new Date().toISOString() }, invoiceData(list, bankCents, receipts)), background);
    return true;
  }

  const byDate = (a, b) => String(a.date).localeCompare(String(b.date)) || a.id.localeCompare(b.id);

  async function createInvoice() {
    if (state.busy || !state.selected.size) return;
    state.busy = true;
    renderPanel();
    try {
      if (await openInvoice([...state.selected.values()].sort(byDate), state.bankCents, '', false)) {
        setStatus(esc(I.t('st.invoiceOpened')), 'ok');
      }
    } catch (e) {
      setStatus(contextError(e) + reportFor(e), 'bad');
    } finally {
      state.busy = false;
      renderPanel();
    }
  }

  /** Invoices for the given payments of the batch, one tab each (in the background when there are several). */
  async function createBatch(indexes) {
    if (state.busy) return;
    const items = indexes.map((i) => state.batch[i]).filter((b) => b && hasOrders(b));
    if (!items.length) return;
    state.busy = true;
    renderPanel();
    let opened = 0;
    try {
      for (let k = 0; k < items.length; k++) {
        const b = items[k];
        const prefix = items.length > 1 ? I.t('batch.progress', { i: k + 1, n: items.length }) + ' ' : '';
        if (!(await openInvoice(b.orders.slice().sort(byDate), b.cents, prefix, items.length > 1))) return;
        b.status = 'opened';
        opened++;
        saveBatch();
        renderBatch();
      }
      setStatus(esc(I.plural(opened, 'plural.invoicesOpened')), 'ok');
    } catch (e) {
      setStatus(contextError(e) + reportFor(e), 'bad');
    } finally {
      state.busy = false;
      renderPanel();
    }
  }

  /**
   * All invoices of the given payments on one invoice page (oldest payment first), each starting on a new printed
   * page, so printing the page gives one PDF.
   */
  async function createCombined(indexes) {
    if (state.busy) return;
    const items = indexes.map((i) => state.batch[i]).filter((b) => b && hasOrders(b))
      .sort((a, b) => String(a.foundDate || a.date || '').localeCompare(String(b.foundDate || b.date || '')));
    if (items.length < 2) return;
    state.busy = true;
    renderPanel();
    try {
      const invoices = [];
      for (let k = 0; k < items.length; k++) {
        const list = items[k].orders.slice().sort(byDate);
        const receipts = await loadReceipts(list, I.t('batch.progress', { i: k + 1, n: items.length }) + ' ');
        if (!receipts) return;
        invoices.push(invoiceData(list, items[k].cents, receipts));
        if (k < items.length - 1) await sleep(300);
      }
      await R.openDraft({ createdAt: new Date().toISOString(), invoices }, false);
      for (const b of items) b.status = 'opened';
      saveBatch();
      renderBatch();
      setStatus(esc(I.plural(items.length, 'plural.invoicesOnePage')), 'ok');
    } catch (e) {
      setStatus(contextError(e) + reportFor(e), 'bad');
    } finally {
      state.busy = false;
      renderPanel();
    }
  }

  /** Invoice of one order straight from its row, without changing the selection. */
  async function quickInvoice(order) {
    if (state.busy || !order || !order.id) return;
    state.busy = true;
    renderPanel();
    try {
      if (await openInvoice([order], null, '', false)) setStatus(esc(I.t('st.invoiceOpened')), 'ok');
    } catch (e) {
      setStatus(contextError(e) + reportFor(e), 'bad');
    } finally {
      state.busy = false;
      renderPanel();
    }
  }

  // ---------------------------------------------------------------- invoices for a month

  // At the end of a month all its invoices at once, one per bank payment: the orders of the month with their
  // receipts, grouped into payments (A.groupPayments), optionally checked against the lines of the bank statement
  // (A.matchStatement), adjusted by hand, and opened on the invoice page.
  const MONTH_KEY = 'alifa.month';
  const MONTH_RECEIPTS_KEY = 'alifa.month.receipts';
  const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
  const ISO_MONTH = /^\d{4}-\d{2}$/;
  const ISO_QUARTER = /^(\d{4})-Q([1-4])$/;
  const ISO_YEAR = /^\d{4}$/;
  // "View orders" clicks at most: a quarter or a year a few years back is many pages away, and loading can be stopped
  const MAX_LOADS_PERIOD = 400;
  // receipts kept for the tab at most (characters): the receipts of a long period are loaded again after a reload
  const RECEIPTS_KEPT = 1500000;
  // progress, errors and results of the section; without one the section shows its summary
  let monthNote = { html: '', kind: '' };
  // the loading in progress, which the Stop button ends: { stop }
  let monthRun = null;
  // the invoices and credit notes made before, by their orders (written by the invoice page, see A.markInvoiced)
  const INVOICED_KEY = 'alifa.invoiced';
  let invoiced = A.invoicedIndex({});

  const uiLocale = () => (I.LANGS.find((l) => l.code === I.lang()) || I.LANGS[0]).locale;

  /** "first letter" -> "First letter" in the interface language (option texts made from parts of sentences). */
  function capital(s) {
    return s ? s.charAt(0).toLocaleUpperCase(uiLocale()) + s.slice(1) : s;
  }

  const monthLabel = (ym) => I.dateIn(I.lang(), ym + '-01', { month: 'long', year: 'numeric' });
  const shortDate = (iso) => (iso ? I.dateIn(I.lang(), iso, { day: 'numeric', month: 'numeric' }) : '');

  function lastMonth() {
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  /** A period to choose: a month ("2026-11"), a quarter ("2026-Q4"), a year ("2026") or 'custom'. */
  const isPick = (v) => v === 'custom' || ISO_MONTH.test(v || '') || ISO_QUARTER.test(v || '') || ISO_YEAR.test(v || '');

  /** The months (this one and two years back), the quarters and the years to choose from, and a custom period. */
  function monthOptions() {
    const now = new Date();
    const pick = state.month.pick || lastMonth();
    const option = (value, label) => `<option value="${value}"${value === pick ? ' selected' : ''}>${esc(capital(label))}</option>`;
    const group = (key, html) => `<optgroup label="${esc(I.t(key))}">${html}</optgroup>`;
    let months = '';
    for (let k = 0; k <= 24; k++) {
      const d = new Date(now.getFullYear(), now.getMonth() - k, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      months += option(ym, monthLabel(ym));
    }
    let quarters = '';
    for (let k = 0; k <= 8; k++) {
      const q = now.getFullYear() * 4 + Math.floor(now.getMonth() / 3) - k;
      const value = `${Math.floor(q / 4)}-Q${(q % 4) + 1}`;
      quarters += option(value, periodLabel({ period: value }));
    }
    let years = '';
    for (let k = 0; k <= 2; k++) years += option(String(now.getFullYear() - k), periodLabel({ period: String(now.getFullYear() - k) }));
    return group('month.months', months) + group('month.quarters', quarters) + group('month.years', years) +
      option('custom', I.t('month.custom'));
  }

  const lastDay = (y, mo) => `${y}-${String(mo).padStart(2, '0')}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0')}`;

  /**
   * The chosen period { from, to, period, custom }, or null without dates. period: "2026-11", "2026-Q4", "2026" or
   * "2026-11-01 - 2026-11-20" (custom).
   */
  function monthPeriod() {
    const m = state.month;
    if (m.pick === 'custom') {
      let from = m.from;
      let to = m.to || m.from;
      if (!ISO_DAY.test(from || '') || !ISO_DAY.test(to || '')) return null;
      if (to < from) [from, to] = [to, from];
      return { from, to, period: `${from} - ${to}`, custom: true };
    }
    const q = ISO_QUARTER.exec(m.pick || '');
    if (q) {
      const last = Number(q[2]) * 3;
      return { from: `${q[1]}-${String(last - 2).padStart(2, '0')}-01`, to: lastDay(Number(q[1]), last), period: m.pick, custom: false };
    }
    if (ISO_YEAR.test(m.pick || '')) return { from: m.pick + '-01-01', to: m.pick + '-12-31', period: m.pick, custom: false };
    const ym = ISO_MONTH.test(m.pick || '') ? m.pick : lastMonth();
    const [y, mo] = ym.split('-').map(Number);
    return { from: ym + '-01', to: lastDay(y, mo), period: ym, custom: false };
  }

  /** The period in the interface language: "November 2026", "Q4 2026", "2026" or "1/11/2026 - 20/11/2026". */
  function periodLabel(p) {
    if (p.custom) return `${I.date(p.from)} - ${I.date(p.to)}`;
    const q = ISO_QUARTER.exec(p.period);
    if (q) return I.t('month.quarter', { q: q[2], year: q[1] });
    if (ISO_YEAR.test(p.period)) return I.t('month.year', { year: p.period });
    return monthLabel(p.period);
  }

  /** How many months a period spans (a quarter 3, a year 12). */
  function monthsOf(p) {
    const [y1, m1] = p.from.split('-').map(Number);
    const [y2, m2] = p.to.split('-').map(Number);
    return Math.max(1, (y2 - y1) * 12 + m2 - m1 + 1);
  }

  /** "6 minutes" in the interface language. */
  const minutesText = (n) => new Intl.NumberFormat(uiLocale(), { style: 'unit', unit: 'minute', unitDisplay: 'long' }).format(n);

  /**
   * The progress of loading many receipts one by one: "Loading receipt 37 of 512, about 6 minutes left…" once five of
   * them have taken their time and at least a minute is left. begin() before a receipt is requested, end() after it.
   */
  function receiptTimer() {
    let started = 0;
    let done = 0;
    return {
      begin() { if (!started) started = Date.now(); },
      end() { done++; },
      text(i, n, left) {
        const ms = done >= 5 ? ((Date.now() - started) / done) * left : 0;
        return ms >= 60000 ? I.t('month.loadingReceipts', { i, n, time: minutesText(Math.round(ms / 60000)) })
          : I.t('st.loadingReceipt', { i, n });
      },
    };
  }

  /** The bar under the progress: a share from 0 to 1, or null while it is not known. */
  function monthBar(share) {
    const bar = panel && panel.querySelector('.alifa-month-bar');
    if (!bar) return;
    if (share === null || !Number.isFinite(share)) bar.removeAttribute('value');
    else bar.value = Math.max(0, Math.min(1, share));
  }

  /** Starts a loading that the Stop button can end. */
  function startRun() {
    monthRun = { stop: false };
    state.busy = true;
    renderPanel();
    monthBar(null);
    return monthRun;
  }

  function endRun() {
    monthRun = null;
    state.busy = false;
    renderPanel();
  }

  /**
   * Keeps the section in the tab, so it survives a reload. withReceipts: true keeps the receipts of the loaded orders,
   * an array of order numbers the receipts of those orders (a loading that ended early).
   */
  function saveMonth(withReceipts) {
    const m = state.month;
    try {
      sessionStorage.setItem(MONTH_KEY, JSON.stringify({
        pick: m.pick, from: m.from, to: m.to, mode: m.mode, statement: m.statement, open: m.open,
        loaded: m.loaded, orders: m.orders, rows: m.rows,
      }));
    } catch (e) { /* private window etc. */ }
    if (!withReceipts) return;
    try {
      const ids = (Array.isArray(withReceipts) ? withReceipts : Object.keys(m.orders)).filter((id) => receiptCache.has(id));
      // the tab's storage is shared with AliExpress's own pages: of a long period only the receipts that fit are
      // kept, the others are loaded again when they are needed
      const parts = [];
      let size = 2;
      for (const id of ids) {
        const part = JSON.stringify(id) + ':' + JSON.stringify(receiptCache.get(id));
        size += part.length + 1;
        if (size > RECEIPTS_KEPT) break;
        parts.push(part);
      }
      sessionStorage.setItem(MONTH_RECEIPTS_KEY, '{' + parts.join(',') + '}');
    } catch (e) {
      // the tab's storage is full: the receipts are loaded again when the invoices are made
      try { sessionStorage.removeItem(MONTH_RECEIPTS_KEY); } catch (x) { /* ignore */ }
    }
  }

  function restoreMonth() {
    const m = state.month;
    try {
      const saved = JSON.parse(sessionStorage.getItem(MONTH_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        if (isPick(saved.pick)) m.pick = saved.pick;
        if (ISO_DAY.test(saved.from || '')) m.from = saved.from;
        if (ISO_DAY.test(saved.to || '')) m.to = saved.to;
        if (MODES.includes(saved.mode)) m.mode = saved.mode;
        m.statement = String(saved.statement || '');
        m.open = !!saved.open;
        const l = saved.loaded;
        if (l && ISO_DAY.test(l.from || '') && ISO_DAY.test(l.to || '') && saved.orders && typeof saved.orders === 'object' && Array.isArray(saved.rows)) {
          m.loaded = { from: l.from, to: l.to, period: String(l.period || ''), custom: !!l.custom, mode: MODES.includes(l.mode) ? l.mode : 'payment' };
          if (ISO_DAY.test(l.probeStopped || '')) m.loaded.probeStopped = l.probeStopped;
          m.orders = saved.orders;
          m.rows = saved.rows.filter((r) => r && Array.isArray(r.ids) && r.ids.length && r.ids.every((id) => m.orders[id]))
            .map((r) => ({ ids: r.ids.map(String), on: r.on !== false, credit: r.credit !== false }));
        }
      }
      const raw = JSON.parse(sessionStorage.getItem(MONTH_RECEIPTS_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        for (const [id, r] of Object.entries(raw)) if (r && typeof r === 'object') receiptCache.set(id, r);
      }
    } catch (e) { /* ignore a corrupted record */ }
  }

  /** Every order on the page with its number, whatever its status. */
  function pageOrders() {
    return orderElements().map(readOrder).filter((o) => o.id);
  }

  /**
   * An order of the month from its receipt: the day it was paid, the amount paid by card (what the bank charged),
   * the money refunded. An order whose receipt has no payment was not paid (its status can be in any language of
   * AliExpress), and a closed or cancelled order counts only with the day of its payment.
   */
  function monthEntry(o, raw) {
    const n = A.normalizeReceipt(raw, o.id);
    const payment = raw && raw.paymentInfo && typeof raw.paymentInfo === 'object' && Object.keys(raw.paymentInfo).length;
    if (!n.paidDate && (!payment || CLOSED.test(o.status || ''))) return null;
    return {
      id: o.id,
      date: n.paidDate || n.orderDate || o.date || null,
      cents: n.paidCents,
      total: n.totalCents,
      listCents: Number.isInteger(o.cents) && !o.auto ? o.cents : null,
      currency: n.currency,
      store: n.sellers.join(', ') || o.store || '',
      status: o.status || '',
      refund: n.refund && n.refund.cents ? n.refund.cents : 0,
      auto: !!o.auto,
    };
  }

  function monthSay(html, kind) {
    monthNote = { html, kind: kind || '' };
    if (!panel) return;
    const box = panel.querySelector('.alifa-month-status');
    box.className = 'alifa-month-status' + (kind ? ' alifa-' + kind : '');
    box.innerHTML = html;
  }

  /** The rows of the loaded orders, one invoice per payment, day or order. */
  function groupRows(mode) {
    return A.groupPayments(Object.values(state.month.orders), mode).map((g) => newRow(g.orders.map((o) => o.id)));
  }

  /** A row of these orders: ticked, but not the invoice or the credit note made before with the same orders. */
  function newRow(ids) {
    const made = madeOf(rowInfo({ ids }));
    return { ids, on: !isMade(made.invoice), credit: !isMade(made.credit) };
  }

  /** What of a row was made before: { invoice, credit }, each { number, date }, { partly: true } or null. */
  function madeOf(x) {
    return {
      invoice: A.invoicedState(invoiced, 'invoice', x.list.map((o) => o.id)),
      credit: A.invoicedState(invoiced, 'credit', x.refunded.map((o) => o.id)),
    };
  }

  const isMade = (s) => !!s && !s.partly;

  /**
   * Loads the orders of the chosen period: the order list back to its first day, the receipt of every paid order,
   * and the orders of its checkouts that AliExpress skipped in the list. Then one row per payment.
   * Stop ends the loading of the list and of the receipts without rows; what is loaded stays in the tab, so loading
   * again goes on from there. Stopped while it fills in skipped orders, it shows the payments and the day it got to.
   */
  async function loadMonth() {
    if (state.busy) return;
    const p = monthPeriod();
    if (!p) {
      monthSay(esc(I.t('batch.rangeDates')), 'bad');
      return;
    }
    const inPeriod = (d) => !!d && d >= p.from && d <= p.to;
    const m = state.month;
    // the rows of a period loaded before go away, so they cannot be mistaken for the new ones if loading fails
    m.loaded = null;
    m.orders = {};
    m.rows = null;
    saveMonth();
    const run = startRun();
    const stopped = () => monthSay(esc(I.t('month.stopped')), 'warn');
    // the paid orders of the period, whose receipts are loaded in step 2
    let candidates = [];
    try {
      // 1. the order list (newest first) back to the first day of the period
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      for (let loads = 0; ; loads++) {
        if (run.stop) return stopped();
        const oldest = oldestDate(pageOrders());
        if (oldest && oldest < p.from) break;
        if (loads >= MAX_LOADS_PERIOD) {
          monthSay(esc(I.t('st.loadLimitDate', { oldest: I.date(oldest), date: I.date(p.from) })), 'bad');
          return;
        }
        monthSay(esc(I.t('month.loadingList', { period: periodLabel(p), oldest: oldest ? I.date(oldest) : '?' })));
        // the share of the way back from today to the first day of the period
        monthBar(oldest ? A.daysBetween(oldest, today) / Math.max(1, A.daysBetween(p.from, today)) : null);
        const res = await loadMore();
        if (res === 'end') break;
        if (res === 'stuck') {
          monthSay(esc(I.t('st.stuck')), 'bad');
          return;
        }
      }
      // 2. the receipts of the paid orders of the period, also of orders added by number
      candidates = pageOrders().filter((o) => inPeriod(o.date) && !UNPAID.test(o.status));
      for (const o of state.extra.values()) if (inPeriod(o.date) && !candidates.some((x) => x.id === o.id)) candidates.push(o);
      const entries = new Map();
      const failed = [];
      const timer = receiptTimer();
      let left = candidates.filter((o) => !receiptCache.has(o.id)).length;
      for (let i = 0; i < candidates.length; i++) {
        if (run.stop) return stopped();
        const o = candidates[i];
        let raw = receiptCache.get(o.id) || null;
        if (!raw) {
          monthSay(esc(timer.text(i + 1, candidates.length, left)));
          monthBar(i / candidates.length);
          timer.begin();
          try {
            raw = await R.fetchReceipt(o.id);
            receiptCache.set(o.id, raw);
          } catch (e) {
            // signed out or a robot check: no other receipt can be loaded either
            if (e.code === 'login' || e.code === 'captcha') {
              monthSay(failedHtml([{ order: o, error: e.message, code: e.code }], ''), 'bad');
              return;
            }
            // a closed or cancelled order that was never paid has no receipt; other failures are named at the end
            if (!CLOSED.test(o.status)) failed.push({ order: o, error: e.message, code: e.code || null });
          }
          left--;
          if (i < candidates.length - 1) await sleep(300);
          timer.end();
        }
        const entry = raw ? monthEntry(o, raw) : null;
        if (entry) entries.set(entry.id, entry);
      }
      // 3. orders of the same checkouts that AliExpress skipped in the list (as many tries per month as for a month)
      const days = [...new Set([...entries.values()].map((e) => e.date))].filter(inPeriod).sort();
      const probe = {
        orders: [...entries.values()],
        known: pageOrders().map((o) => o.id).concat([...entries.keys()]),
        max: MAX_PROBES_MONTH * monthsOf(p),
        stop: () => run.stop,
        onDay: (day, k) => monthBar(k / days.length),
      };
      const found = await probeSiblings(days, (text) => monthSay(esc(text)), probe);
      for (const f of found) {
        const entry = receiptCache.has(f.id) ? monthEntry(f, receiptCache.get(f.id)) : null;
        if (entry) entries.set(entry.id, entry);
      }
      // 4. one row per payment (or per day, per order)
      m.orders = Object.fromEntries(entries);
      m.loaded = { from: p.from, to: p.to, period: p.period, custom: p.custom, mode: m.mode };
      if (probe.stoppedAt) m.loaded.probeStopped = probe.stoppedAt;
      m.rows = groupRows(m.mode);
      saveMonth(true);
      // receipts that could not be loaded are named above the payments, which are without those orders
      monthNote = failed.length ? { html: failedHtml(failed, '', I.t('month.partly')), kind: 'warn' }
        : entries.size ? { html: '', kind: '' } : { html: esc(I.t('batch.rangeEmpty')), kind: 'bad' };
    } catch (e) {
      monthSay(contextError(e) + reportFor(e), 'bad');
    } finally {
      // stopped, signed out, a robot check or an error: the receipts loaded so far stay in the tab also when the page
      // is reloaded (as for the robot check), so the next try goes on from there
      if (!m.loaded && candidates.some((o) => receiptCache.has(o.id))) saveMonth(candidates.map((o) => o.id));
      endRun();
    }
  }

  /** The orders of a row, the oldest payment first, then by number. */
  function rowOrders(row) {
    return row.ids.map((id) => state.month.orders[id]).filter(Boolean)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.id.length - b.id.length || a.id.localeCompare(b.id));
  }

  /** Sums and days of a row: what the bank charged, the money refunded, the first and the last day of payment. */
  function rowInfo(row) {
    const list = rowOrders(row);
    const dates = list.map((o) => o.date).filter(Boolean).sort();
    const counts = new Map();
    for (const o of list) counts.set(o.currency, (counts.get(o.currency) || 0) + 1);
    return {
      list,
      cents: list.reduce((sum, o) => sum + o.cents, 0),
      refund: list.reduce((sum, o) => sum + (o.refund || 0), 0),
      refunded: list.filter((o) => o.refund > 0),
      first: dates[0] || null,
      last: dates[dates.length - 1] || null,
      currency: topCurrency(counts) || 'EUR',
    };
  }

  /** The rows against the pasted bank statement: the paired line of every payment and refund, and the lines left. */
  function monthMatch(infos) {
    const lines = A.parsePayments(state.month.statement).filter((l) => l.cents);
    const res = A.matchStatement(lines,
      infos.map((x) => ({ cents: x.cents, date: x.last, currency: x.currency })),
      infos.map((x) => (x.refund ? { cents: x.refund, date: x.last, currency: x.currency } : null)));
    return {
      lines,
      pay: res.payments.map((j) => (j < 0 ? null : lines[j])),
      back: res.refunds.map((j) => (j < 0 ? null : lines[j])),
      unused: res.unused.map((j) => lines[j]),
    };
  }

  /** "5 invoices and 1 credit note" */
  function documentsText(invoices, credits) {
    const inv = I.plural(invoices, 'plural.invoices');
    return credits ? I.t('month.total', { invoices: inv, credits: I.plural(credits, 'plural.creditNotes') }) : inv;
  }

  function tag(text, kind) {
    return `<span class="alifa-tag alifa-tag-${kind}">${esc(text)}</span>`;
  }

  /** "✓ on the statement 22/11" (a payment posted after the end of the month shows the day of the next month). */
  function statementTag(line) {
    if (!line) return tag(I.t('month.notInStatement'), 'warn');
    return tag(line.date ? I.t('month.inStatement', { date: shortDate(line.date) }) : I.t('month.inStatementAny'), 'ok');
  }

  /** "invoice already made 3/12, AE-20261103-6663", or a warning that some of the orders are on another invoice. */
  function madeTag(made, key) {
    if (!made) return '';
    if (made.partly) return tag(I.t('month.partlyInvoiced'), 'warn');
    return tag(I.t(key, { date: shortDate(made.date), number: made.number }), 'done');
  }

  /** "Make again" at a document made before that is not ticked. */
  function againButton(attr, i) {
    return `<button type="button" ${attr}="${i}">${esc(I.t('month.again'))}</button>`;
  }

  function paymentRow(row, i, x, match, made) {
    const days = x.first !== x.last ? `${shortDate(x.first)} - ${shortDate(x.last)}` : shortDate(x.last);
    const stores = [...new Set(x.list.map((o) => o.store).filter(Boolean))];
    const storeText = stores.length > 3 ? `${stores.slice(0, 2).join(', ')}, +${stores.length - 2}` : stores.join(', ');
    const missing = x.list.some((o) => o.auto) ? ` <i>${esc(I.t('list.wasMissing'))}</i>` : '';
    const check = match.lines.length ? statementTag(match.pay[i]) : '';
    const button = (attr, key, title) => `<button type="button" ${attr}="${i}" title="${esc(I.t(title))}">${esc(I.t(key))}</button>`;
    const acts = (isMade(made.invoice) && !row.on ? againButton('data-m-again', i) : '') +
      (x.list.length > 1 ? button('data-m-split', 'month.split', 'month.splitTitle') : '') +
      (i > 0 ? button('data-m-join', 'month.join', 'month.joinTitle') : '') +
      button('data-m-show', 'month.show', 'batch.selectTitle');
    return `<li class="alifa-m-row${row.on ? '' : ' alifa-m-off'}">` +
      `<input type="checkbox" data-m-on="${i}"${row.on ? ' checked' : ''} title="${esc(I.t('month.includeTitle'))}" aria-label="${esc(I.t('month.includeTitle'))}">` +
      `<div class="alifa-m-main"><div><b>${esc(days)}</b> · ${esc(orders(x.list.length))}</div>` +
      `<div class="alifa-m-sub">${esc(storeText)}${missing}</div>${madeTag(made.invoice, 'month.invoiced')}${check}` +
      `<div class="alifa-m-acts">${acts}</div></div>` +
      `<span class="alifa-m-sum">${esc(I.money(x.cents, x.currency))}</span></li>`;
  }

  /** The credit note of a payment with refunded orders, right under it. */
  function creditRow(row, i, x, match, made) {
    if (!x.refund) return '';
    const day = x.refunded.map((o) => o.date).filter(Boolean).sort().pop() || x.last;
    const check = match.lines.length ? statementTag(match.back[i]) : '';
    const acts = isMade(made.credit) && !row.credit ? againButton('data-m-again-credit', i) : '';
    return `<li class="alifa-m-row alifa-m-credit${row.credit ? '' : ' alifa-m-off'}">` +
      `<input type="checkbox" data-m-credit="${i}"${row.credit ? ' checked' : ''} title="${esc(I.t('month.includeCreditTitle'))}" aria-label="${esc(I.t('month.includeCreditTitle'))}">` +
      `<div class="alifa-m-main"><div><b>${esc(I.t('inv.typeCredit'))}</b></div>` +
      `<div class="alifa-m-sub">${esc(I.plural(x.refunded.length, 'plural.refundFor', { date: shortDate(day) }))}</div>` +
      `${madeTag(made.credit, 'month.creditInvoiced')}${check}<div class="alifa-m-acts">${acts}</div></div>` +
      `<span class="alifa-m-sum">${esc(I.money(-x.refund, x.currency))}</span></li>`;
  }

  /**
   * What was loaded and, with a statement, how many payments are on it and which of its lines have no payment.
   * The rows show the rest (orders AliExpress skipped, the day on the statement, documents made before).
   */
  function monthSummary(match) {
    const m = state.month;
    const groups = I.plural(m.rows.length, m.loaded.mode === 'payment' ? 'plural.payments' : 'plural.invoices');
    let text = capital(I.t('month.loaded', { period: periodLabel(m.loaded), orders: orders(Object.keys(m.orders).length), payments: groups }));
    if (m.loaded.probeStopped) text += ' ' + I.t('month.probeStopped', { date: I.date(m.loaded.probeStopped) });
    if (match.lines.length) {
      text += ' ' + I.t('month.statementCount', { ok: match.pay.filter(Boolean).length, n: m.rows.length });
      if (match.unused.length) {
        const lines = match.unused.slice(0, 3).map((l) => l.line).join('; ') + (match.unused.length > 3 ? '; …' : '');
        text += ' ' + I.plural(match.unused.length, 'plural.statementUnused', { lines });
      }
    }
    return text;
  }

  function renderMonth() {
    if (!panel) return;
    const m = state.month;
    const box = panel.querySelector('.alifa-month-status');
    const list = panel.querySelector('.alifa-month-list');
    const foot = panel.querySelector('.alifa-month-foot');
    panel.querySelector('.alifa-month-load').disabled = state.busy;
    panel.querySelector('.alifa-month-run').hidden = !monthRun;
    panel.querySelector('.alifa-month-stop').disabled = !monthRun || monthRun.stop;
    const p = m.loaded || monthPeriod() || { custom: true };
    panel.querySelector('.alifa-month-export').textContent = I.t(p.custom || !ISO_MONTH.test(p.period) ? 'month.exportPeriod' : 'month.exportMonth');
    let summary = '';
    if (!m.rows || !m.rows.length) {
      list.innerHTML = '';
      foot.hidden = true;
    } else {
      const infos = m.rows.map(rowInfo);
      const match = monthMatch(infos);
      const made = infos.map(madeOf);
      list.innerHTML = m.rows.map((row, i) => paymentRow(row, i, infos[i], match, made[i]) + creditRow(row, i, infos[i], match, made[i])).join('');
      let invoices = 0;
      let credits = 0;
      const sums = new Map();
      const add = (cur, cents) => sums.set(cur, (sums.get(cur) || 0) + cents);
      m.rows.forEach((row, i) => {
        if (row.on) {
          invoices++;
          add(infos[i].currency, infos[i].cents);
        }
        if (row.credit && infos[i].refund) {
          credits++;
          add(infos[i].currency, -infos[i].refund);
        }
      });
      panel.querySelector('.alifa-month-docs').textContent = documentsText(invoices, credits);
      panel.querySelector('.alifa-month-sum').textContent = [...sums].map(([cur, cents]) => I.money(cents, cur)).join(' + ');
      foot.hidden = false;
      for (const b of foot.querySelectorAll('button')) b.disabled = state.busy || !(invoices + credits);
      for (const b of list.querySelectorAll('button, input')) b.disabled = state.busy;
      summary = monthSummary(match);
    }
    // before a quarter or a year is loaded: it takes a while, and it can be stopped
    const long = !summary && !state.busy && (ISO_QUARTER.test(m.pick || '') || ISO_YEAR.test(m.pick || ''));
    const html = monthNote.html || (summary ? esc(summary) : long ? esc(I.t('month.longHint')) : '');
    const kind = monthNote.html ? monthNote.kind : summary ? (m.loaded.probeStopped ? 'warn' : 'ok') : '';
    box.className = 'alifa-month-status' + (kind ? ' alifa-' + kind : '');
    box.innerHTML = html;
  }

  /** A change of the rows by hand: saved, and the summary shows again. */
  function monthChanged() {
    monthNote = { html: '', kind: '' };
    saveMonth();
    renderMonth();
  }

  /** Ticks the orders of a row on the page and fills in its amount and day, as "Select" of several payments. */
  function showMonthRow(i) {
    const row = state.month.rows && state.month.rows[i];
    if (!row || state.busy) return;
    const x = rowInfo(row);
    state.selected.clear();
    for (const o of x.list) {
      const order = { id: o.id, cents: Number.isInteger(o.listCents) ? o.listCents : o.total, currency: o.currency, date: o.date, store: o.store, status: o.status };
      state.selected.set(o.id, order);
      // an order AliExpress skipped in the list is shown in the panel's list as such
      if (o.auto && !state.extra.has(o.id)) state.extra.set(o.id, Object.assign({ auto: true, dateRaw: '' }, order));
    }
    state.bankCents = x.cents;
    state.bankDate = x.last;
    panel.querySelector('.alifa-bank').value = I.amount(x.cents);
    panel.querySelector('.alifa-date').value = x.last || '';
    saveSelection();
    decorate();
    renderPanel();
    const first = orderElements().find((el) => el.classList.contains('alifa-selected'));
    if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /**
   * Loads the receipts missing from the cache (e.g. after the tab was reloaded); false when one could not be loaded
   * or the loading was stopped.
   */
  async function ensureReceipts(list) {
    const missing = list.filter((o) => !receiptCache.has(o.id));
    const failed = [];
    const timer = receiptTimer();
    let got = 0;
    for (let i = 0; i < missing.length; i++) {
      if (monthRun && monthRun.stop) {
        if (got) saveMonth(true);
        monthSay(esc(I.t('month.stopped')), 'warn');
        return false;
      }
      monthSay(esc(timer.text(i + 1, missing.length, missing.length - i)));
      monthBar(i / missing.length);
      timer.begin();
      try {
        receiptCache.set(missing[i].id, await R.fetchReceipt(missing[i].id));
        got++;
      } catch (e) {
        failed.push({ order: missing[i], error: e.message, code: e.code || null });
        // signed out or a robot check: no other receipt can be loaded either
        if (e.code === 'login' || e.code === 'captcha') break;
      }
      if (i < missing.length - 1) await sleep(300);
      timer.end();
    }
    // also when one failed: the loaded ones stay in the tab for the next try
    if (got) saveMonth(true);
    if (failed.length) {
      monthSay(failedHtml(failed, ''), 'bad');
      return false;
    }
    return true;
  }

  /** One payment for the invoice page (see invoiceData): its receipts, the bank amount, and what of it is made. */
  function partData(p) {
    return {
      bankCents: p.pay ? p.pay.cents : null,
      receipts: p.x.list.map((o) => receiptCache.get(o.id)),
      listTotals: Object.fromEntries(p.x.list.filter((o) => Number.isInteger(o.listCents)).map((o) => [o.id, o.listCents])),
      listStatus: Object.fromEntries(p.x.list.map((o) => [o.id, o.status || ''])),
      invoice: p.row.on,
      credit: !!(p.row.credit && p.x.refund),
      creditDate: p.back && p.back.date ? p.back.date : undefined,
    };
  }

  /**
   * The ticked invoices and credit notes on one invoice page: it opens the print window for each of them in turn
   * ('each'), shows all of them for one print ('pdf'), or downloads the CSV and the ISDOC files of all of them
   * ('export'). One document alone opens as one invoice, printed from its page.
   */
  async function monthOutput(kind) {
    const m = state.month;
    if (state.busy || !m.rows) return;
    const infos = m.rows.map(rowInfo);
    const match = monthMatch(infos);
    const parts = m.rows.map((row, i) => ({ row, x: infos[i], pay: match.pay[i], back: match.back[i] }))
      .filter((p) => p.row.on || (p.row.credit && p.x.refund));
    if (!parts.length) {
      monthSay(esc(I.t('month.nothing')), 'bad');
      return;
    }
    // Stop and the progress only when receipts have to be loaded again (after the tab was reloaded)
    if (parts.some((p) => p.x.list.some((o) => !receiptCache.has(o.id)))) startRun();
    else {
      state.busy = true;
      renderPanel();
    }
    try {
      if (!(await ensureReceipts(parts.flatMap((p) => p.x.list)))) return;
      const invoices = parts.filter((p) => p.row.on).length;
      const credits = parts.filter((p) => p.row.credit && p.x.refund).length;
      const docs = documentsText(invoices, credits);
      const createdAt = new Date().toISOString();
      if (kind !== 'export' && invoices + credits === 1) {
        // one document: its type can still be switched on its page
        await R.openDraft(Object.assign({ createdAt }, partData(parts[0]), { invoice: true, credit: true }, invoices ? {} : { docType: 'credit' }), false);
      } else {
        await R.openDraft({
          createdAt, invoices: parts.map(partData), docType: 'all', period: m.loaded.period,
          exportOnOpen: kind === 'export', printEach: kind === 'each',
        }, false);
      }
      monthSay(esc(I.t('month.opened', { documents: docs })), 'ok');
    } catch (e) {
      monthSay(contextError(e) + reportFor(e), 'bad');
    } finally {
      endRun();
    }
  }

  /** The controls of the section (called by buildPanel). */
  function wireMonth() {
    const m = state.month;
    const box = panel.querySelector('.alifa-month');
    box.addEventListener('toggle', () => {
      m.open = box.open;
      saveMonth();
    });
    const pick = panel.querySelector('.alifa-month-pick');
    if (!m.pick || pick.value !== m.pick) m.pick = pick.value;
    const custom = panel.querySelector('.alifa-month-custom');
    const from = panel.querySelector('.alifa-month-custom .alifa-range-from');
    const to = panel.querySelector('.alifa-month-custom .alifa-range-to');
    from.value = m.from;
    to.value = m.to;
    pick.addEventListener('change', () => {
      m.pick = pick.value;
      custom.hidden = m.pick !== 'custom';
      // a message about the period chosen before goes, unless it belongs to the payments shown
      if (!m.rows && !state.busy) monthNote = { html: '', kind: '' };
      saveMonth();
      renderMonth();
    });
    from.addEventListener('change', () => {
      m.from = ISO_DAY.test(from.value) ? from.value : '';
      saveMonth();
    });
    to.addEventListener('change', () => {
      m.to = ISO_DAY.test(to.value) ? to.value : '';
      saveMonth();
    });
    const mode = panel.querySelector('.alifa-month-mode');
    mode.value = m.mode;
    mode.addEventListener('change', () => {
      m.mode = MODES.includes(mode.value) ? mode.value : 'payment';
      // the loaded orders are grouped again right away
      if (m.loaded && m.rows && !state.busy) {
        m.loaded.mode = m.mode;
        m.rows = groupRows(m.mode);
      }
      monthChanged();
    });
    panel.querySelector('.alifa-month-load').addEventListener('click', loadMonth);
    // the loading stops after the request in progress; what is loaded stays
    panel.querySelector('.alifa-month-stop').addEventListener('click', () => {
      if (!monthRun || monthRun.stop) return;
      monthRun.stop = true;
      monthSay(esc(I.t('month.stopping')));
      renderMonth();
    });
    const statement = panel.querySelector('.alifa-month-statement');
    statement.value = m.statement;
    statement.addEventListener('input', () => {
      m.statement = statement.value;
      monthChanged();
    });
    const list = panel.querySelector('.alifa-month-list');
    list.addEventListener('change', (e) => {
      const box = e.target.closest('[data-m-on], [data-m-credit]');
      if (!box || !m.rows || state.busy) return;
      const invoice = box.dataset.mOn !== undefined;
      const row = m.rows[Number(invoice ? box.dataset.mOn : box.dataset.mCredit)];
      if (!row) return;
      if (invoice) {
        row.on = box.checked;
        row.credit = box.checked; // the credit note of a payment left out is left out too (it can be ticked again)
      } else {
        row.credit = box.checked;
      }
      monthChanged();
    });
    list.addEventListener('click', (e) => {
      if (state.busy || !m.rows) return;
      const split = e.target.closest('[data-m-split]');
      const join = e.target.closest('[data-m-join]');
      const show = e.target.closest('[data-m-show]');
      const again = e.target.closest('[data-m-again], [data-m-again-credit]');
      if (split) {
        const i = Number(split.dataset.mSplit);
        const row = m.rows[i];
        if (!row || row.ids.length < 2) return;
        // an order already on an invoice of its own stays unticked
        m.rows.splice(i, 1, ...rowOrders(row).map((o) => {
          const one = newRow([o.id]);
          return { ids: one.ids, on: row.on && one.on, credit: row.credit && one.credit };
        }));
        monthChanged();
      } else if (again) {
        // a document made before is made once more
        const credit = again.dataset.mAgainCredit !== undefined;
        const row = m.rows[Number(credit ? again.dataset.mAgainCredit : again.dataset.mAgain)];
        if (!row) return;
        if (credit) row.credit = true;
        else row.on = true;
        monthChanged();
      } else if (join) {
        const i = Number(join.dataset.mJoin);
        if (!(i > 0 && m.rows[i] && m.rows[i - 1])) return;
        const prev = m.rows[i - 1];
        const row = m.rows[i];
        m.rows.splice(i - 1, 2, { ids: prev.ids.concat(row.ids), on: prev.on || row.on, credit: prev.credit || row.credit });
        monthChanged();
      } else if (show) {
        showMonthRow(Number(show.dataset.mShow));
      }
    });
    panel.querySelector('.alifa-month-each').addEventListener('click', () => monthOutput('each'));
    panel.querySelector('.alifa-month-pdf').addEventListener('click', () => monthOutput('pdf'));
    panel.querySelector('.alifa-month-export').addEventListener('click', () => monthOutput('export'));
  }

  // ---------------------------------------------------------------- start

  async function start() {
    await loadSettings();
    restoreSelection();
    restoreBatch();
    restoreMonth();
    buildPanel();
    decorate();
    renderPanel();
    try {
      // the documents made before; an invoice printed meanwhile shows at its payment right away
      chrome.storage.local.get(INVOICED_KEY).then((r) => {
        invoiced = A.invoicedIndex(r[INVOICED_KEY]);
        renderMonth();
      }, () => {});
      chrome.storage.onChanged.addListener(async (changes, area) => {
        if (area !== 'local') return;
        if (changes[INVOICED_KEY]) {
          invoiced = A.invoicedIndex(changes[INVOICED_KEY].newValue);
          renderMonth();
        }
        if (!changes[S.KEY]) return;
        const before = I.lang();
        await loadSettings();
        if (I.lang() !== before) refreshLanguage();
        else fillProfiles();
      });
    } catch (e) { /* the extension was updated in the meantime */ }
    let pending = null;
    new MutationObserver((mutations) => {
      if (mutations.every((m) => panel.contains(m.target) || (m.target.closest && m.target.closest('.alifa-pick, .alifa-one')))) return;
      clearTimeout(pending);
      pending = setTimeout(() => { decorate(); renderPanel(); }, 250);
    }).observe(document.body, { childList: true, subtree: true });
  }

  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
