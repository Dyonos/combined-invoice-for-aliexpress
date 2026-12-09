/* Combined Invoice for AliExpress - settings for companies, invoice texts and language. */
(async () => {
  'use strict';
  const A = globalThis.AliFa;
  const S = globalThis.AliFaSettings;
  const I = globalThis.AliFaI18n;
  const D = globalThis.AliFaDocs;
  const $ = (id) => document.getElementById(id);
  let settings = await S.load();
  I.setLang(settings.lang);

  // the next numbers of the own number series by year ('' = a format without the year), kept apart from the settings:
  // the invoice page moves them on when it uses a number
  const SERIES_KEY = 'alifa.series';
  // the documents made (AliFa.markInvoiced): they go into the settings backup with the next numbers
  const INVOICED_KEY = 'alifa.invoiced';
  const store = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local ? chrome.storage.local : null;
  const objOf = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  // a company just filled in from the last order on My orders: the page says what to check (once)
  const PREFILLED_KEY = 'alifa.prefilled';
  const kept = store ? await store.get([SERIES_KEY, INVOICED_KEY, PREFILLED_KEY]) : {};
  let seriesNext = store ? objOf(objOf(kept[SERIES_KEY]).next) : objOf(globalThis.ALIFA_SERIES);
  let invoicedRecords = objOf(kept[INVOICED_KEY]);
  // the next number typed here is saved with the Save button; until then a number used meanwhile updates the field
  let nextEdited = false;
  // no company yet (e.g. right after installation): show how to begin
  $('welcome').hidden = settings.profiles.some((p) => String(p.name || '').trim());

  const FIELDS = [
    ['name', 'opt.f.name', 'c6'],
    ['street', 'opt.f.street', 'c3'],
    ['city', 'opt.f.city', 'c3'],
    ['country', 'opt.f.country', 'c2'],
    ['ico', 'opt.f.ico', 'c2'],
    ['dic', 'opt.f.dic', 'c2'],
    ['icdph', 'opt.f.icdph', 'c2'],
  ];

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function applyTexts() {
    document.documentElement.lang = I.lang();
    I.apply(document);
    $('lang').innerHTML = I.langOptions(I.lang());
    $('docLang').innerHTML = I.langOptions(settings.invoiceLang || 'en');
    document.title = `${I.t('brand')} - ${I.t('opt.title')}`;
    try {
      $('version').textContent = 'v' + chrome.runtime.getManifest().version;
    } catch (e) {
      $('version').textContent = globalThis.ALIFA_VERSION ? 'v' + globalThis.ALIFA_VERSION : ''; // preview outside the extension
    }
  }

  function render() {
    $('profiles').innerHTML = settings.profiles.map((p, i) => `
      <div class="card" data-index="${i}">
        <div class="grid">
          ${FIELDS.map(([key, label, cls]) => `<label class="${cls}">${esc(I.t(label))}<input data-field="${key}" type="text" value="${esc(p[key])}"></label>`).join('')}
        </div>
        <div class="row logo-row">
          <span class="logo-label">${esc(I.t('opt.logo'))}</span>
          ${p.logo ? `<img class="logo-preview" src="${esc(p.logo)}" alt="">` : ''}
          <label class="btn file-btn"><span>${esc(I.t('opt.logoChoose'))}</span><input type="file" accept="image/png,image/jpeg,image/webp" data-logo="${i}" hidden></label>
          ${p.logo ? `<button type="button" class="btn" data-logo-remove="${i}">${esc(I.t('opt.logoRemove'))}</button>` : ''}
          <span class="muted">${esc(I.t('opt.logoHint'))}</span>
        </div>
        <div class="row">
          <label class="default"><input type="radio" name="default" value="${esc(p.id)}" ${p.id === settings.profileId ? 'checked' : ''}> ${esc(I.t('opt.default'))}</label>
          <span class="spacer"></span>
          <button type="button" class="btn danger" data-remove="${i}" ${settings.profiles.length < 2 ? 'disabled' : ''}>${esc(I.t('opt.remove'))}</button>
        </div>
      </div>`).join('');
    // the title: "Invoice" or the neutral one in the invoice language, or an own one
    const style = D.titleStyle(settings.title);
    setRadio('titleStyle', style || 'own');
    $('title').value = style ? '' : settings.title;
    setRadio('numbering', settings.numbering === 'series' ? 'series' : 'auto');
    $('prefix').value = settings.numberPrefix;
    $('seriesFormat').value = settings.seriesFormat;
    $('localCurrency').checked = settings.localCurrency !== false;
    $('supplier').value = settings.supplier;
    $('euNote').value = settings.euNote;
    $('euDefault').checked = settings.euDefault !== false;
    $('shipNote').value = settings.shipNote;
    $('shipNoteOn').checked = !!settings.shipNoteOn;
    $('invoiceNote').value = settings.invoiceNote || '';
    $('signOn').checked = !!(settings.show && settings.show.sign);
    $('signMadeBy').value = settings.signMadeBy || '';
    $('signApprovedBy').value = settings.signApprovedBy || '';
    $('signPosting').value = settings.signPosting || '';
    $('docLang').value = settings.invoiceLang || 'en';
    updateChoices();
  }

  function radio(name) {
    const r = document.querySelector(`input[name="${name}"]:checked`);
    return r ? r.value : '';
  }

  function setRadio(name, value) {
    for (const r of document.querySelectorAll(`input[name="${name}"]`)) r.checked = r.value === value;
  }

  function todayParts() {
    const d = new Date();
    return [String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')];
  }

  // the next number shown is the one of this year (a format with the year) or of the series without the year
  const seriesKey = () => (D.yearlySeries($('seriesFormat').value) ? todayParts()[0] : '');
  const nextValue = () => Math.max(1, parseInt($('seriesNext').value, 10) || 1);

  /** The titles in the invoice language, the examples of the numbers, and the fields of the chosen options. */
  function updateChoices() {
    const lang = $('docLang').value || settings.invoiceLang || 'en';
    $('titleInvoice').textContent = `${I.tIn(lang, 'doc.invoice')} / ${I.tIn(lang, 'doc.creditNote')}`;
    $('titleSummary').textContent = `${I.tIn(lang, 'doc.summary')} / ${I.tIn(lang, 'doc.refundSummary')}`;
    const [y, m, d] = todayParts();
    $('numAuto').textContent = I.t('opt.numAuto', { example: `${$('prefix').value.trim() || S.DEFAULTS.numberPrefix}-${y}${m}${d}-6663` });
    if (!nextEdited) $('seriesNext').value = String(Math.max(1, parseInt(seriesNext[seriesKey()], 10) || 1));
    $('numSeries').textContent = I.t('opt.numSeries', { example: D.seriesNumber($('seriesFormat').value, y, nextValue()) });
    $('title').disabled = radio('titleStyle') !== 'own';
    const series = radio('numbering') === 'series';
    $('prefix').disabled = series;
    $('seriesFormat').disabled = !series;
    $('seriesNext').disabled = !series;
  }

  function collect() {
    const profiles = [...document.querySelectorAll('#profiles .card')].map((card, i) => {
      const p = { id: settings.profiles[i].id, logo: settings.profiles[i].logo || '' };
      for (const [key] of FIELDS) p[key] = card.querySelector(`[data-field="${key}"]`).value.trim();
      return p;
    });
    const def = document.querySelector('input[name="default"]:checked');
    const style = radio('titleStyle');
    const ownTitle = $('title').value.trim();
    return Object.assign({}, settings, {
      profiles,
      profileId: def ? def.value : profiles[0].id,
      title: style === 'summary' ? D.SUMMARY_TITLE : style === 'own' && ownTitle ? ownTitle : S.DEFAULTS.title,
      numbering: radio('numbering') === 'series' ? 'series' : 'auto',
      numberPrefix: $('prefix').value.trim() || S.DEFAULTS.numberPrefix,
      seriesFormat: $('seriesFormat').value.trim() || S.DEFAULTS.seriesFormat,
      localCurrency: $('localCurrency').checked,
      signMadeBy: $('signMadeBy').value.trim(),
      signApprovedBy: $('signApprovedBy').value.trim(),
      signPosting: $('signPosting').value.trim(),
      show: Object.assign({}, settings.show, { sign: $('signOn').checked }),
      supplier: $('supplier').value.trim(),
      euNote: $('euNote').value.trim() || S.DEFAULTS.euNote,
      euDefault: $('euDefault').checked,
      shipNote: $('shipNote').value.trim() || S.DEFAULTS.shipNote,
      shipNoteOn: $('shipNoteOn').checked,
      invoiceNote: $('invoiceNote').value.trim(),
      invoiceLang: $('docLang').value || 'en',
      lang: I.lang(),
    });
  }

  function flash(text) {
    $('status').textContent = text;
    setTimeout(() => { if ($('status').textContent === text) $('status').textContent = ''; }, 3000);
  }

  // the language is saved right away, other changes only with the Save button
  $('lang').addEventListener('change', async (e) => {
    settings = collect();
    I.setLang(e.target.value);
    settings.lang = I.lang();
    applyTexts();
    render();
    const stored = await S.load();
    stored.lang = settings.lang;
    await S.save(stored);
  });
  $('docLang').addEventListener('change', async () => {
    updateChoices();
    settings = collect();
    const stored = await S.load();
    stored.invoiceLang = settings.invoiceLang;
    await S.save(stored);
  });
  $('add').addEventListener('click', () => {
    settings = collect();
    settings.profiles.push({ id: 'p' + Date.now().toString(36), name: '', street: '', city: '', country: '', ico: '', dic: '', icdph: '' });
    render();
  });
  $('profiles').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove]');
    if (!btn) return;
    settings = collect();
    const removed = settings.profiles.splice(Number(btn.dataset.remove), 1)[0];
    if (removed && removed.id === settings.profileId) settings.profileId = settings.profiles[0].id;
    render();
  });
  /** Image file -> PNG data URL of at most 600 x 200 px, so the settings stay small. */
  function logoDataUrl(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 600 / img.naturalWidth, 200 / img.naturalHeight);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('image'));
      };
      img.src = url;
    });
  }

  // logo of a company: chosen here, saved with the Save button like the other fields
  $('profiles').addEventListener('change', async (e) => {
    const input = e.target.closest('[data-logo]');
    if (!input || !input.files || !input.files[0]) return;
    const file = input.files[0];
    settings = collect();
    try {
      settings.profiles[Number(input.dataset.logo)].logo = await logoDataUrl(file);
    } catch (err) {
      flash(I.t('opt.logoFailed'));
      return;
    }
    render();
  });
  $('profiles').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-logo-remove]');
    if (!btn) return;
    settings = collect();
    settings.profiles[Number(btn.dataset.logoRemove)].logo = '';
    render();
  });
  // the title and numbering options: their examples and fields follow the choice
  for (const input of document.querySelectorAll('input[name="titleStyle"], input[name="numbering"]')) input.addEventListener('change', updateChoices);
  $('prefix').addEventListener('input', updateChoices);
  $('seriesFormat').addEventListener('input', updateChoices);
  $('seriesNext').addEventListener('input', () => {
    nextEdited = true;
    updateChoices();
  });
  // a number used on the invoice page meanwhile moves the next number on
  if (store && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes[INVOICED_KEY]) invoicedRecords = objOf(changes[INVOICED_KEY].newValue);
      if (changes[PREFILLED_KEY] && changes[PREFILLED_KEY].newValue) showPrefilled(changes[PREFILLED_KEY].newValue);
      if (!changes[SERIES_KEY]) return;
      seriesNext = objOf(objOf(changes[SERIES_KEY].newValue).next);
      updateChoices();
    });
  }

  $('save').addEventListener('click', async () => {
    settings = collect();
    await S.save(settings);
    if (nextEdited) {
      const key = seriesKey();
      seriesNext = Object.assign({}, seriesNext, { [key]: nextValue() });
      if (store) {
        const saved = objOf((await store.get(SERIES_KEY))[SERIES_KEY]);
        await store.set({ [SERIES_KEY]: Object.assign({}, saved, { next: Object.assign({}, objOf(saved.next), { [key]: nextValue() }) }) });
      }
      nextEdited = false;
    }
    flash(I.t('opt.saved'));
  });
  // backup: companies and texts to a file and back (e.g. when reinstalling the extension), with the next numbers of
  // the own number series and the documents made, so a new installation goes on with the same numbers
  $('export').addEventListener('click', () => {
    // like the settings, the next number is the one on the page, saved or not
    const series = nextEdited ? Object.assign({}, seriesNext, { [seriesKey()]: nextValue() }) : seriesNext;
    const data = JSON.stringify(S.toExport(collect(), { series, invoiced: invoicedRecords }), null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = 'combined-invoice-settings.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('import').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let data = null;
    try {
      data = JSON.parse(await file.text());
    } catch (err) {
      data = null;
    }
    const imported = S.fromExport(data);
    if (!imported) {
      flash(I.t('opt.importFailed'));
      return;
    }
    settings = Object.assign({}, collect(), imported);
    if (imported.lang) I.setLang(imported.lang);
    settings.lang = I.lang();
    if (!settings.profiles.some((p) => p.id === settings.profileId)) settings.profileId = settings.profiles[0].id;
    // the next numbers and the documents made of the backup: a number never goes back, and a document this browser
    // knows keeps its record
    const series = S.seriesFromExport(data);
    const invoiced = S.invoicedFromExport(data);
    if (store && (Object.keys(series).length || Object.keys(invoiced).length)) {
      const got = await store.get([SERIES_KEY, INVOICED_KEY]);
      const savedSeries = objOf(got[SERIES_KEY]);
      seriesNext = S.mergeSeries(objOf(savedSeries.next), series);
      invoicedRecords = A.mergeInvoiced(got[INVOICED_KEY], invoiced, todayParts().join('-'));
      await store.set({ [SERIES_KEY]: Object.assign({}, savedSeries, { next: seriesNext }), [INVOICED_KEY]: invoicedRecords });
      nextEdited = false;
    }
    applyTexts();
    render();
    await S.save(settings);
    flash(I.t('opt.imported'));
  });
  $('reset').addEventListener('click', () => {
    settings = Object.assign(JSON.parse(JSON.stringify(S.DEFAULTS)), { lang: I.lang() });
    render();
    flash(I.t('opt.resetDone'));
  });

  /** The company filled in from the last order: shown with what to check, its company ID field ready to type in. */
  async function showPrefilled(value) {
    if (!value || !value.id) return;
    // a note left from long ago (the settings did not open then) is not shown any more
    if (!(Date.now() - Number(value.at) < 3600000)) {
      if (store) await store.remove(PREFILLED_KEY);
      return;
    }
    settings = await S.load();
    render();
    $('welcome').hidden = true;
    $('prefilled').hidden = false;
    const i = settings.profiles.findIndex((p) => p.id === value.id);
    const field = i < 0 ? null : document.querySelector(`#profiles .card[data-index="${i}"] input[data-field="ico"]`);
    if (field) {
      field.scrollIntoView({ block: 'center' });
      field.focus();
    }
    if (store) await store.remove(PREFILLED_KEY);
  }

  applyTexts();
  render();
  showPrefilled(kept[PREFILLED_KEY]);
})();
