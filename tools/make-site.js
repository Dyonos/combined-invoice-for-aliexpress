// Website on GitHub Pages: node tools/make-site.js
// -> docs/index.html (English) and docs/<language>/index.html, a guide "one invoice for several AliExpress orders" in
//    every language, docs/sitemap.xml. The pictures: node tools/make-store-images.js --site
// GitHub Pages serves the docs folder of the main branch. Button labels on the pages come from src/i18n.js, so they
// read the same as in the extension. The pages load nothing from other servers: no scripts, cookies or web fonts.
'use strict';
const fs = require('fs');
const path = require('path');
const I = require('../src/i18n.js');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs');
const SITE = 'https://dyonos.github.io/combined-invoice-for-aliexpress/';
const REPO = 'https://github.com/Dyonos/combined-invoice-for-aliexpress';
const BOARD = 'https://ingrep.featurebase.app';
const MY_ORDERS = 'https://www.aliexpress.com/p/order/index.html';
const STORE = {
  chrome: 'https://chromewebstore.google.com/detail/combined-invoice-for-alie/ajnecbhkoohhidmgjphfdgeahjhmhfab',
  firefox: 'https://addons.mozilla.org/firefox/addon/combined-invoice-aliexpress/',
  // Microsoft Edge Add-ons: in review. Put the address of the listing here once it is published.
  edge: '',
};
const LANGS = ['en', 'sk', 'cs', 'de', 'pl'];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------------------------------------------------------------- texts
// u(key) = a label of the extension in this language, s = all texts of the extension in this language

const TEXTS = {
  en: (u, s) => ({
    label: 'English',
    ogLocale: 'en_GB',
    guideSlug: 'one-invoice-for-several-aliexpress-orders',
    nav: { guide: 'Guide', faq: 'Questions' },
    store: { chrome: 'Add to Chrome', firefox: 'Add to Firefox', edge: 'Microsoft Edge', soon: 'coming to Edge Add-ons' },
    alt: {
      orders: 'The panel on the AliExpress My orders page: three orders ticked, the bank amount €37.70 and the message that the total matches.',
      invoice: 'The invoice made from the three orders, with the panel on the left and a green check that the total matches the bank amount.',
      batch: 'Several payments at once: three lines from a bank statement, each with the orders found for it.',
      month: 'Invoices for a month: the November payments checked against the bank statement, one of them already invoiced, and the button to save each invoice as a PDF.',
    },
    home: {
      title: 'One AliExpress invoice for several orders - Combined Invoice',
      description: 'Free extension for Chrome, Edge and Firefox. Puts AliExpress orders paid with one card payment on one invoice that matches your bank statement. PDF, CSV, ISDOC.',
      h1: 'One invoice for several AliExpress orders',
      lead: 'One AliExpress checkout often becomes several orders from different stores, but your bank shows one card payment. Combined Invoice puts all orders behind that payment on one invoice, and its total matches the amount charged to your card to the cent.',
      note: 'Free and open source. No account, no ads, no tracking.',
      heroCaption: 'Three orders of one card payment, found by the bank amount.',
      howTitle: 'How it works',
      steps: [
        `<b>Open My orders</b> on AliExpress. The extension adds a checkbox to every order and a small panel.`,
        `<b>Enter the bank amount</b> and, if you like, the payment date, and click ${u('panel.find')}. Or tick the orders yourself.`,
        `<b>Click ${u('panel.create')}.</b> The invoice lists every order with its items, shipping, discounts, fees and VAT, and checks the total against the bank amount.`,
        `<b>Save it as a PDF</b> or download it as CSV or ISDOC for your accounting software.`,
      ],
      guideLink: 'Step-by-step guide with tips',
      matchTitle: 'Totals you can trust',
      matchText: 'All amounts come from the official receipt of each order, the same data AliExpress shows under its Receipt button, not from guessing what is on the page. Summary lines that AliExpress shows twice, symbolic shipping that is not charged and orders that the list skips are taken care of.',
      invoiceCaption: 'The invoice checks itself against the bank amount. Quantities and prices can be changed right on it.',
      featuresTitle: 'What your bookkeeping needs',
      features: [
        ['Several payments at once', 'Paste amounts and dates from your bank statement, one payment per line, and get one invoice per payment.'],
        ['Invoices for a month', 'All orders of a month, a quarter or a year at once: one invoice per payment, credit notes for refunds and a check against your bank statement, each invoice in a PDF of its own.'],
        ['CSV and ISDOC export', 'A table for Excel, or ISDOC electronic invoices that Czech and Slovak accounting software imports.'],
        ['Credit notes', 'Refunded orders get a credit note made from the same receipts.'],
        ['Changes on the invoice', 'Change a quantity, a price or a fee, or add a line by hand. Totals and VAT are calculated again.'],
        ['17 languages', 'The panel and the invoice in 17 languages, each set separately. Your logo, product images and order dates on the invoice if you want them.'],
      ],
      privacyTitle: 'Your data stays in your browser',
      privacyText: 'The extension reads only your own signed-in AliExpress account, and only when you use it. It has no server, sends none of your data anywhere and has no analytics or affiliate links. This website has no cookies and no tracking either.',
      privacyLink: 'Privacy policy',
      faqTitle: 'Questions',
      faq: [
        ['Is it free?', 'Yes. Free and open source under the MIT license, with no paid version and no account.'],
        ['Doesn\'t AliExpress give one invoice for several orders?', 'AliExpress makes a receipt for each order separately. When one checkout is split into orders from several stores, you get several receipts but one payment on your bank statement. The extension puts them together on one invoice.'],
        ['Can I use it for my accounting?', 'The invoice is compiled from your AliExpress order data. Whether it is enough for your bookkeeping or VAT depends on the rules in your country, so check with your accountant.'],
        ['Which browsers does it work in?', 'Chrome and Edge 131 or newer and Firefox 142 or newer, on a computer.', 'Until it appears in Microsoft Edge Add-ons, Edge can install it from the Chrome Web Store.'],
        ['Something doesn\'t work or is missing?', `Write it on the <a href="${BOARD}">feedback board</a>. You can post ideas and problems and vote for them without an account.`],
      ],
      ctaTitle: 'Get it free',
    },
    guide: {
      title: 'How to get one invoice for several AliExpress orders',
      description: 'AliExpress splits one checkout into several orders, each with its own receipt. How to turn them into one invoice that matches your bank payment, step by step.',
      intro: 'You paid once, but AliExpress shows several orders, one for every store in your cart. Each order has its own receipt, while your bank statement shows a single card payment. For bookkeeping you usually need one document per payment, with a total that matches the bank amount. This guide shows how to get it in a few minutes.',
      whyTitle: 'Why one payment becomes several orders',
      why: 'AliExpress creates a separate order for every store you buy from. The orders are paid together, so the bank shows one amount, but each order has its own number, receipt and total. Adding them up by hand takes time, and coupons, store discounts and shipping are split between the orders in ways that are hard to follow.',
      needTitle: 'What you need',
      need: ['A computer with Chrome, Edge or Firefox.', 'Your AliExpress account.', 'The payment from your bank statement: the amount, and ideally the date.'],
      stepsTitle: 'Step by step',
      steps: [
        ['1. Install the extension', ['Add Combined Invoice for AliExpress from the Chrome Web Store or Firefox Add-ons. It is free and needs no account.']],
        ['2. Open My orders', [`Sign in to AliExpress and open <a href="${MY_ORDERS}">My orders</a>. A panel appears in the bottom right corner, and every order gets an ${u('pick.label')} checkbox.`]],
        ['3. Fill in your company', [`Click ${u('panel.edit')} next to ${u('panel.invoiceTo')} and fill in the company the invoice is for: name, address, ${s['opt.f.ico']}, ${s['opt.f.dic']} and ${s['opt.f.icdph']}. You do this only once, and you can add more companies.`]],
        ['4. Find the orders of the payment', [
          `Type the amount from your bank statement into ${u('panel.bankAmount')} and, if you know it, the ${u('panel.paymentDate')}. Click ${u('panel.find')}. The extension finds the orders from one day that add up exactly to that amount. With a date it also looks 1 to 3 days earlier, because banks often post card payments later, and it loads older orders by itself.`,
          `You can also tick the orders yourself. When they add up to the bank amount, the panel shows ${u('sum.match')}.`,
        ], 'orders'],
        ['5. Create and check the invoice', [
          `Click ${u('panel.create')}. The invoice opens in a new tab with every order, its items, quantities and prices, shipping, discounts and fees, and a VAT summary at the bottom. A green line confirms that the total matches the bank amount.`,
          'If something needs a change, click a quantity, a price or an amount on the invoice and type a new value. The order total and the VAT are calculated again.',
        ], 'invoice'],
        ['6. Save it as a PDF or export it', [`Click ${u('inv.print')} and choose ${u('inv.savePdf')} as the printer (in Firefox ${u('inv.savePdfFirefox')}). For accounting software, use ${u('inv.exportCsv')} or ${u('inv.exportIsdoc')}.`]],
      ],
      tipsTitle: 'Tips',
      tips: [
        `<b>Several payments at once.</b> Open ${u('batch.title')} in the panel and paste lines from your bank statement, one payment per line, for example <code>${esc(s['batch.example'])}</code>. The extension finds the orders of each payment, and ${u('batch.createOne')} puts all invoices into one PDF, each on its own page.`,
        `<b>An order is missing from the list.</b> AliExpress sometimes leaves orders out of the list. Type the order number from the confirmation e-mail under ${u('panel.missing')} and click ${u('panel.add')}. With a payment date, the extension also fills in such orders by itself.`,
        `<b>Money came back.</b> When an order was refunded, the invoice page switches to a ${u('inv.typeCredit')}.`,
        `<b>Just one order.</b> Click ${u('pick.one')} next to the order, or ${u('detail.create')} on its detail page.`,
        `<b>Invoices for a month.</b> Open ${u('month.title')}, choose a month, a quarter or a year and click ${u('month.load')}. The extension puts the orders of each payment on one invoice and makes credit notes for refunds. Paste the lines of your bank statement to check every payment, then click ${u('inv.saveEach')}: the print window opens for each invoice in turn and every PDF gets a name by its date. One invoice per day or per order and a custom period are options there too.`,
        '<b>Language of the invoice.</b> The invoice can be in any of 17 languages. You choose it in the settings, separately from the panel.',
      ],
      faq: [
        ['Is the invoice an official AliExpress document?', 'No. It is put together from the official receipts of your orders, which AliExpress shows under the Receipt button of each order. Whether it is enough for your bookkeeping or VAT depends on the rules in your country; check with your accountant.'],
        ['Does the extension send my orders anywhere?', `No. It runs only in your browser, reads your own account only while you use it and sends nothing anywhere. See the <a href="${REPO}/blob/main/PRIVACY.md">privacy policy</a>.`],
        ['It doesn\'t find my payment.', `Enter the exact amount in the currency of your AliExpress account and add the payment date. If it still doesn't work, tell us on the <a href="${BOARD}">feedback board</a>.`],
      ],
      ctaTitle: 'Try it on your next payment',
    },
    footer: {
      disclaimer: 'Combined Invoice for AliExpress is not affiliated with AliExpress or Alibaba.',
      guide: 'Guide', privacy: 'Privacy policy', source: 'Source code', changelog: 'Changelog', board: 'Ideas and problems',
    },
  }),

  sk: (u, s) => ({
    label: 'Slovenčina',
    ogLocale: 'sk_SK',
    guideSlug: 'jedna-faktura-za-viac-objednavok-z-aliexpressu',
    nav: { guide: 'Návod', faq: 'Otázky' },
    store: { chrome: 'Pridať do Chrome', firefox: 'Pridať do Firefoxu', edge: 'Microsoft Edge', soon: 'čoskoro v Edge Add-ons' },
    alt: {
      orders: 'Panel na stránke Moje objednávky na AliExpresse: tri zaškrtnuté objednávky, suma z banky 37,70 € a správa, že súčet sedí.',
      invoice: 'Faktúra z troch objednávok s panelom vľavo a zelenou kontrolou, že súčet sedí so sumou z banky.',
      batch: 'Viac platieb naraz: tri riadky z výpisu z banky a ku každému nájdené objednávky.',
      month: 'Faktúry za mesiac: novembrové platby skontrolované s výpisom z banky, jedna z nich už s faktúrou, a tlačidlo na uloženie každej faktúry ako PDF.',
    },
    home: {
      title: 'Jedna faktúra za viac objednávok z AliExpressu - Súhrnná faktúra',
      description: 'Bezplatný doplnok pre Chrome, Edge a Firefox. Objednávky z AliExpressu zaplatené jednou platbou spojí do jednej faktúry so sumou z banky. PDF, CSV, ISDOC.',
      h1: 'Jedna faktúra za viac objednávok z AliExpressu',
      lead: 'Jeden nákup na AliExpresse sa často rozdelí na viac objednávok z rôznych obchodov, no v banke je jedna platba kartou. Súhrnná faktúra pre AliExpress spojí všetky objednávky tejto platby do jednej faktúry a jej suma sedí so sumou stiahnutou z karty na cent.',
      note: 'Zadarmo a s otvoreným zdrojovým kódom. Bez registrácie, bez reklám, bez sledovania.',
      heroCaption: 'Tri objednávky jednej platby kartou, nájdené podľa sumy z banky.',
      howTitle: 'Ako to funguje',
      steps: [
        `<b>Otvorte Moje objednávky</b> na AliExpresse. Doplnok pridá ku každej objednávke zaškrtávacie políčko a zobrazí malý panel.`,
        `<b>Zadajte sumu z banky</b>, prípadne aj dátum platby, a kliknite na ${u('panel.find')}. Objednávky môžete zaškrtnúť aj sami.`,
        `<b>Kliknite na ${u('panel.create')}.</b> Faktúra obsahuje každú objednávku s položkami, dopravou, zľavami, poplatkami a DPH a porovná súčet so sumou z banky.`,
        `<b>Uložte ju ako PDF</b> alebo ju stiahnite ako CSV či ISDOC pre účtovný softvér.`,
      ],
      guideLink: 'Podrobný návod s tipmi',
      matchTitle: 'Sumy, ktorým môžete veriť',
      matchText: 'Všetky sumy pochádzajú z oficiálnej účtenky každej objednávky, teda z tých istých údajov, ktoré AliExpress ukazuje pri každej objednávke, nie z odhadu toho, čo je na stránke. Súhrnné riadky, ktoré AliExpress zobrazuje dvakrát, symbolickú dopravu, ktorá sa neplatí, aj objednávky, ktoré zoznam vynechá, doplnok vyrieši za vás.',
      invoiceCaption: 'Faktúra sa sama porovná so sumou z banky. Množstvá a ceny sa dajú zmeniť priamo na nej.',
      featuresTitle: 'Všetko, čo potrebuje účtovníctvo',
      features: [
        ['Viac platieb naraz', 'Vložte sumy a dátumy z výpisu, jednu platbu na riadok, a ku každej platbe dostanete jednu faktúru.'],
        ['Faktúry za mesiac', 'Všetky objednávky mesiaca, štvrťroka alebo roka naraz: jedna faktúra na platbu, dobropisy k vráteným peniazom a kontrola s výpisom z banky, každá faktúra v samostatnom PDF.'],
        ['Export do CSV a ISDOC', 'Tabuľka pre Excel alebo elektronické faktúry ISDOC, ktoré načíta český a slovenský účtovný softvér.'],
        ['Dobropisy', 'Vrátené objednávky dostanú dobropis z tých istých účteniek.'],
        ['Úpravy na faktúre', 'Zmeňte množstvo, cenu alebo poplatok, prípadne pridajte riadok ručne. Súčty a DPH sa prepočítajú.'],
        ['17 jazykov', 'Panel aj faktúra v 17 jazykoch, každý sa nastavuje zvlášť. Ak chcete, aj vaše logo, obrázky produktov a dátumy objednávok.'],
      ],
      privacyTitle: 'Vaše údaje ostávajú vo vašom prehliadači',
      privacyText: 'Doplnok číta len váš vlastný prihlásený účet na AliExpresse, a to len vtedy, keď ho používate. Nemá žiadny server, nikam neposiela žiadne vaše údaje a nepoužíva analytiku ani affiliate odkazy. Ani tento web nepoužíva cookies ani sledovanie.',
      privacyLink: 'Zásady ochrany súkromia (po anglicky)',
      faqTitle: 'Otázky',
      faq: [
        ['Je doplnok zadarmo?', 'Áno. Je bezplatný a s otvoreným zdrojovým kódom pod licenciou MIT, bez platenej verzie a bez registrácie.'],
        ['Nedá AliExpress jednu faktúru za viac objednávok?', 'AliExpress vystaví účtenku ku každej objednávke zvlášť. Keď sa jeden nákup rozdelí na objednávky z viacerých obchodov, máte viac účteniek, ale na výpise jednu platbu. Doplnok ich spojí do jednej faktúry.'],
        ['Môžem faktúru použiť v účtovníctve?', 'Faktúra je zostavená z údajov vašich objednávok na AliExpresse. Či vám stačí ako doklad do účtovníctva alebo pre DPH, závisí od pravidiel vo vašej krajine, preto si to overte s tým, kto vám vedie účtovníctvo.'],
        ['V ktorých prehliadačoch funguje?', 'V Chrome a Edge od verzie 131 a vo Firefoxe od verzie 142, na počítači.', 'Kým nebude v obchode Microsoft Edge Add-ons, dá sa v Edge nainštalovať z Chrome Web Store.'],
        ['Niečo nefunguje alebo chýba?', `Napíšte to na <a href="${BOARD}">nástenku nápadov a problémov</a>. Nápady a problémy tam môžete pridávať aj za ne hlasovať bez registrácie.`],
      ],
      ctaTitle: 'Nainštalujte si doplnok zadarmo',
    },
    guide: {
      title: 'Ako získať jednu faktúru za viac objednávok z AliExpressu',
      description: 'AliExpress rozdelí jeden nákup na viac objednávok, každú s vlastnou účtenkou. Návod krok za krokom, ako z nich urobiť jednu faktúru so sumou z banky.',
      intro: 'Platili ste raz, no AliExpress ukazuje viac objednávok, jednu za každý obchod v košíku. Každá objednávka má vlastnú účtenku, ale na výpise z banky je jedna platba kartou. Do účtovníctva zvyčajne potrebujete jeden doklad za platbu so sumou, ktorá sedí s bankou. Tento návod ukáže, ako ho získať za pár minút.',
      whyTitle: 'Prečo sa z jednej platby stane viac objednávok',
      why: 'AliExpress vytvorí samostatnú objednávku pre každý obchod, v ktorom nakupujete. Objednávky sa platia spolu, takže banka ukáže jednu sumu, ale každá objednávka má vlastné číslo, účtenku a sumu. Sčítavať ich ručne trvá dlho a kupóny, zľavy obchodov a doprava sa medzi objednávky rozdelia spôsobom, ktorý sa ťažko sleduje.',
      needTitle: 'Čo budete potrebovať',
      need: ['Počítač s prehliadačom Chrome, Edge alebo Firefox.', 'Váš účet na AliExpresse.', 'Platbu z výpisu z banky: sumu a ideálne aj dátum.'],
      stepsTitle: 'Krok za krokom',
      steps: [
        ['1. Nainštalujte doplnok', ['Pridajte si Súhrnnú faktúru pre AliExpress z Chrome Web Store alebo z Firefox Add-ons. Je zadarmo a netreba registráciu.']],
        ['2. Otvorte Moje objednávky', [`Prihláste sa na AliExpress a otvorte <a href="${MY_ORDERS}">Moje objednávky</a> (My orders). Vpravo dole sa objaví panel a pri každej objednávke políčko ${u('pick.label')}.`]],
        ['3. Vyplňte svoju firmu', [`Kliknite na ${u('panel.edit')} vedľa ${u('panel.invoiceTo')} a vyplňte firmu, na ktorú má byť faktúra: názov, adresu, ${s['opt.f.ico']}, ${s['opt.f.dic']} a ${s['opt.f.icdph']}. Stačí to urobiť raz a firiem môžete pridať aj viac.`]],
        ['4. Nájdite objednávky platby', [
          `Do poľa ${u('panel.bankAmount')} zadajte sumu z výpisu a ak ho poznáte, aj ${u('panel.paymentDate')}. Kliknite na ${u('panel.find')}. Doplnok nájde objednávky z jedného dňa, ktorých súčet sa presne rovná tejto sume. S dátumom hľadá aj 1 až 3 dni pred ním, lebo banky platby kartou často zaúčtujú neskôr, a staršie objednávky si načíta sám.`,
          `Objednávky môžete zaškrtnúť aj sami. Keď ich súčet sedí so sumou z banky, panel ukáže ${u('sum.match')}.`,
        ], 'orders'],
        ['5. Vytvorte a skontrolujte faktúru', [
          `Kliknite na ${u('panel.create')}. Faktúra sa otvorí v novej karte so všetkými objednávkami, ich položkami, množstvami a cenami, dopravou, zľavami a poplatkami a so súhrnom DPH na konci. Zelený riadok potvrdí, že súčet sedí so sumou z banky.`,
          'Ak treba niečo zmeniť, kliknite na množstvo, cenu alebo sumu na faktúre a napíšte novú hodnotu. Súčet objednávky aj DPH sa prepočítajú.',
        ], 'invoice'],
        ['6. Uložte ju ako PDF alebo ju exportujte', [`Kliknite na ${u('inv.print')} a ako tlačiareň vyberte ${u('inv.savePdf')}. Pre účtovný softvér použite ${u('inv.exportCsv')} alebo ${u('inv.exportIsdoc')}.`]],
      ],
      tipsTitle: 'Tipy',
      tips: [
        `<b>Viac platieb naraz.</b> V paneli otvorte ${u('batch.title')} a vložte riadky z výpisu, jednu platbu na riadok, napríklad <code>${esc(s['batch.example'])}</code>. Doplnok nájde objednávky ku každej platbe a tlačidlo ${u('batch.createOne')} dá všetky faktúry do jedného PDF, každú na samostatnú stranu.`,
        `<b>Objednávka v zozname chýba.</b> AliExpress niekedy objednávky v zozname vynechá. Číslo objednávky z potvrdzujúceho e-mailu zadajte do poľa ${u('panel.missing')} a kliknite na ${u('panel.add')}. S dátumom platby doplnok také objednávky doplní aj sám.`,
        `<b>Peniaze sa vrátili.</b> Keď vám za objednávku vrátili peniaze, stránka faktúry sa prepne na ${u('inv.typeCredit')}.`,
        `<b>Len jedna objednávka.</b> Kliknite na ${u('pick.one')} pri objednávke alebo na ${u('detail.create')} na jej detaile.`,
        `<b>Faktúry za mesiac.</b> Otvorte ${u('month.title')}, vyberte mesiac, štvrťrok alebo rok a kliknite na ${u('month.load')}. Doplnok dá objednávky každej platby na jednu faktúru a k vráteným peniazom pripraví dobropisy. Vložte riadky z výpisu z banky, aby skontroloval každú platbu, a potom kliknite na ${u('inv.saveEach')}: tlačové okno sa otvorí postupne pre každú faktúru a každé PDF dostane názov podľa dátumu. Jedna faktúra na deň alebo na objednávku a vlastné obdobie sú tam tiež.`,
        '<b>Jazyk faktúry.</b> Faktúra môže byť v ktoromkoľvek zo 17 jazykov. Vyberiete ho v nastaveniach, nezávisle od panela.',
      ],
      faq: [
        ['Je faktúra oficiálny doklad AliExpressu?', 'Nie. Je zostavená z oficiálnych účteniek vašich objednávok, ktoré AliExpress ukazuje pri každej objednávke. Či vám stačí do účtovníctva alebo pre DPH, závisí od pravidiel vo vašej krajine; overte si to s tým, kto vám vedie účtovníctvo.'],
        ['Posiela doplnok moje objednávky niekam?', `Nie. Beží len vo vašom prehliadači, váš účet číta len vtedy, keď ho používate, a nič nikam neposiela. Viac v <a href="${REPO}/blob/main/PRIVACY.md">zásadách ochrany súkromia</a> (po anglicky).`],
        ['Nenájde moju platbu.', `Zadajte presnú sumu v mene vášho účtu na AliExpresse a pridajte dátum platby. Ak to stále nejde, napíšte nám na <a href="${BOARD}">nástenku nápadov a problémov</a>.`],
      ],
      ctaTitle: 'Vyskúšajte to pri ďalšej platbe',
    },
    footer: {
      disclaimer: 'Súhrnná faktúra pre AliExpress (Combined Invoice for AliExpress) nie je spojená s AliExpressom ani so spoločnosťou Alibaba.',
      guide: 'Návod', privacy: 'Ochrana súkromia', source: 'Zdrojový kód', changelog: 'Zoznam zmien', board: 'Nápady a problémy',
    },
  }),

  cs: (u, s) => ({
    label: 'Čeština',
    ogLocale: 'cs_CZ',
    guideSlug: 'jedna-faktura-za-vice-objednavek-z-aliexpressu',
    nav: { guide: 'Návod', faq: 'Otázky' },
    store: { chrome: 'Přidat do Chromu', firefox: 'Přidat do Firefoxu', edge: 'Microsoft Edge', soon: 'brzy v Edge Add-ons' },
    alt: {
      orders: 'Panel na stránce Moje objednávky na AliExpressu: tři zaškrtnuté objednávky, částka z banky 37,70 € a zpráva, že součet sedí.',
      invoice: 'Faktura ze tří objednávek s panelem vlevo a zelenou kontrolou, že součet sedí s částkou z banky.',
      batch: 'Více plateb najednou: tři řádky z výpisu z banky a ke každému nalezené objednávky.',
      month: 'Faktury za měsíc: listopadové platby zkontrolované podle výpisu z banky, jedna z nich už s fakturou, a tlačítko pro uložení každé faktury jako PDF.',
    },
    home: {
      title: 'Jedna faktura za více objednávek z AliExpressu - Souhrnná faktura',
      description: 'Bezplatný doplněk pro Chrome, Edge a Firefox. Objednávky z AliExpressu zaplacené jednou platbou spojí do jedné faktury s částkou z banky. PDF, CSV, ISDOC.',
      h1: 'Jedna faktura za více objednávek z AliExpressu',
      lead: 'Jeden nákup na AliExpressu se často rozdělí na více objednávek z různých obchodů, ale v bance je jedna platba kartou. Souhrnná faktura pro AliExpress spojí všechny objednávky této platby do jedné faktury a její částka sedí s částkou strženou z karty na haléř.',
      note: 'Zdarma a s otevřeným zdrojovým kódem. Bez registrace, bez reklam, bez sledování.',
      heroCaption: 'Tři objednávky jedné platby kartou, nalezené podle částky z banky.',
      howTitle: 'Jak to funguje',
      steps: [
        `<b>Otevřete Moje objednávky</b> na AliExpressu. Doplněk přidá ke každé objednávce zaškrtávací políčko a zobrazí malý panel.`,
        `<b>Zadejte částku z banky</b>, případně i datum platby, a klikněte na ${u('panel.find')}. Objednávky můžete zaškrtnout i sami.`,
        `<b>Klikněte na ${u('panel.create')}.</b> Faktura obsahuje každou objednávku s položkami, dopravou, slevami, poplatky a DPH a porovná součet s částkou z banky.`,
        `<b>Uložte ji jako PDF</b> nebo ji stáhněte jako CSV či ISDOC pro účetní software.`,
      ],
      guideLink: 'Podrobný návod s tipy',
      matchTitle: 'Částky, kterým můžete věřit',
      matchText: 'Všechny částky pocházejí z oficiální účtenky každé objednávky, tedy ze stejných údajů, které AliExpress ukazuje u každé objednávky, ne z odhadu toho, co je na stránce. Souhrnné řádky, které AliExpress zobrazuje dvakrát, symbolickou dopravu, která se neplatí, i objednávky, které seznam vynechá, doplněk vyřeší za vás.',
      invoiceCaption: 'Faktura se sama porovná s částkou z banky. Množství a ceny lze změnit přímo na ní.',
      featuresTitle: 'Vše, co potřebuje účetnictví',
      features: [
        ['Více plateb najednou', 'Vložte částky a data z výpisu, jednu platbu na řádek, a ke každé platbě dostanete jednu fakturu.'],
        ['Faktury za měsíc', 'Všechny objednávky měsíce, čtvrtletí nebo roku najednou: jedna faktura na platbu, dobropisy k vráceným penězům a kontrola s výpisem z banky, každá faktura v samostatném PDF.'],
        ['Export do CSV a ISDOC', 'Tabulka pro Excel nebo elektronické faktury ISDOC, které načte český a slovenský účetní software.'],
        ['Dobropisy', 'Vrácené objednávky dostanou dobropis ze stejných účtenek.'],
        ['Úpravy na faktuře', 'Změňte množství, cenu nebo poplatek, případně přidejte řádek ručně. Součty a DPH se přepočítají.'],
        ['17 jazyků', 'Panel i faktura v 17 jazycích, každý se nastavuje zvlášť. Pokud chcete, i vaše logo, obrázky produktů a data objednávek.'],
      ],
      privacyTitle: 'Vaše údaje zůstávají ve vašem prohlížeči',
      privacyText: 'Doplněk čte jen váš vlastní přihlášený účet na AliExpressu, a to jen tehdy, když ho používáte. Nemá žádný server, nikam neposílá žádné vaše údaje a nepoužívá analytiku ani affiliate odkazy. Ani tento web nepoužívá cookies ani sledování.',
      privacyLink: 'Zásady ochrany soukromí (anglicky)',
      faqTitle: 'Otázky',
      faq: [
        ['Je doplněk zdarma?', 'Ano. Je bezplatný a s otevřeným zdrojovým kódem pod licencí MIT, bez placené verze a bez registrace.'],
        ['Nevystaví AliExpress jednu fakturu za více objednávek?', 'AliExpress vystaví účtenku ke každé objednávce zvlášť. Když se jeden nákup rozdělí na objednávky z více obchodů, máte více účtenek, ale na výpisu jednu platbu. Doplněk je spojí do jedné faktury.'],
        ['Mohu fakturu použít v účetnictví?', 'Faktura je sestavená z údajů vašich objednávek na AliExpressu. Zda vám stačí jako doklad do účetnictví nebo pro DPH, závisí na pravidlech ve vaší zemi, proto si to ověřte s tím, kdo vám vede účetnictví.'],
        ['Ve kterých prohlížečích funguje?', 'V Chrome a Edge od verze 131 a ve Firefoxu od verze 142, na počítači.', 'Dokud nebude v obchodě Microsoft Edge Add-ons, lze ho v Edge nainstalovat z Chrome Web Store.'],
        ['Něco nefunguje nebo chybí?', `Napište to na <a href="${BOARD}">nástěnku nápadů a problémů</a>. Nápady a problémy tam můžete přidávat i pro ně hlasovat bez registrace.`],
      ],
      ctaTitle: 'Nainstalujte si doplněk zdarma',
    },
    guide: {
      title: 'Jak získat jednu fakturu za více objednávek z AliExpressu',
      description: 'AliExpress rozdělí jeden nákup na více objednávek, každou s vlastní účtenkou. Návod krok za krokem, jak z nich udělat jednu fakturu s částkou z banky.',
      intro: 'Platili jste jednou, ale AliExpress ukazuje více objednávek, jednu za každý obchod v košíku. Každá objednávka má vlastní účtenku, ale na výpisu z banky je jedna platba kartou. Do účetnictví obvykle potřebujete jeden doklad za platbu s částkou, která sedí s bankou. Tento návod ukáže, jak ho získat za pár minut.',
      whyTitle: 'Proč se z jedné platby stane více objednávek',
      why: 'AliExpress vytvoří samostatnou objednávku pro každý obchod, ve kterém nakupujete. Objednávky se platí společně, takže banka ukáže jednu částku, ale každá objednávka má vlastní číslo, účtenku a částku. Sčítat je ručně trvá dlouho a kupony, slevy obchodů a doprava se mezi objednávky rozdělí způsobem, který se těžko sleduje.',
      needTitle: 'Co budete potřebovat',
      need: ['Počítač s prohlížečem Chrome, Edge nebo Firefox.', 'Váš účet na AliExpressu.', 'Platbu z výpisu z banky: částku a ideálně i datum.'],
      stepsTitle: 'Krok za krokem',
      steps: [
        ['1. Nainstalujte doplněk', ['Přidejte si Souhrnnou fakturu pro AliExpress z Chrome Web Store nebo z Firefox Add-ons. Je zdarma a nepotřebuje registraci.']],
        ['2. Otevřete Moje objednávky', [`Přihlaste se na AliExpress a otevřete <a href="${MY_ORDERS}">Moje objednávky</a>. Vpravo dole se objeví panel a u každé objednávky políčko ${u('pick.label')}.`]],
        ['3. Vyplňte svou firmu', [`Klikněte na ${u('panel.edit')} vedle ${u('panel.invoiceTo')} a vyplňte firmu, na kterou má být faktura: název, adresu, ${s['opt.f.ico']}, ${s['opt.f.dic']} a ${s['opt.f.icdph']}. Stačí to udělat jednou a firem můžete přidat i víc.`]],
        ['4. Najděte objednávky platby', [
          `Do pole ${u('panel.bankAmount')} zadejte částku z výpisu, a pokud ho znáte, i ${u('panel.paymentDate')}. Klikněte na ${u('panel.find')}. Doplněk najde objednávky z jednoho dne, jejichž součet se přesně rovná této částce. S datem hledá i 1 až 3 dny před ním, protože banky platby kartou často zaúčtují později, a starší objednávky si načte sám.`,
          `Objednávky můžete zaškrtnout i sami. Když jejich součet sedí s částkou z banky, panel ukáže ${u('sum.match')}.`,
        ], 'orders'],
        ['5. Vytvořte a zkontrolujte fakturu', [
          `Klikněte na ${u('panel.create')}. Faktura se otevře v nové kartě se všemi objednávkami, jejich položkami, množstvím a cenami, dopravou, slevami a poplatky a se souhrnem DPH na konci. Zelený řádek potvrdí, že součet sedí s částkou z banky.`,
          'Pokud je potřeba něco změnit, klikněte na množství, cenu nebo částku na faktuře a napište novou hodnotu. Součet objednávky i DPH se přepočítají.',
        ], 'invoice'],
        ['6. Uložte ji jako PDF nebo ji exportujte', [`Klikněte na ${u('inv.print')} a jako tiskárnu vyberte ${u('inv.savePdf')}. Pro účetní software použijte ${u('inv.exportCsv')} nebo ${u('inv.exportIsdoc')}.`]],
      ],
      tipsTitle: 'Tipy',
      tips: [
        `<b>Více plateb najednou.</b> V panelu otevřete ${u('batch.title')} a vložte řádky z výpisu, jednu platbu na řádek, například <code>${esc(s['batch.example'])}</code>. Doplněk najde objednávky ke každé platbě a tlačítko ${u('batch.createOne')} dá všechny faktury do jednoho PDF, každou na samostatnou stranu.`,
        `<b>Objednávka v seznamu chybí.</b> AliExpress někdy objednávky v seznamu vynechá. Číslo objednávky z potvrzovacího e-mailu zadejte do pole ${u('panel.missing')} a klikněte na ${u('panel.add')}. S datem platby doplněk takové objednávky doplní i sám.`,
        `<b>Peníze se vrátily.</b> Když vám za objednávku vrátili peníze, stránka faktury se přepne na ${u('inv.typeCredit')}.`,
        `<b>Jen jedna objednávka.</b> Klikněte na ${u('pick.one')} u objednávky nebo na ${u('detail.create')} na jejím detailu.`,
        `<b>Faktury za měsíc.</b> Otevřete ${u('month.title')}, vyberte měsíc, čtvrtletí nebo rok a klikněte na ${u('month.load')}. Doplněk dá objednávky každé platby na jednu fakturu a k vráceným penězům připraví dobropisy. Vložte řádky z výpisu z banky, aby zkontroloval každou platbu, a pak klikněte na ${u('inv.saveEach')}: okno tisku se otevře postupně pro každou fakturu a každé PDF dostane název podle data. Jedna faktura na den nebo na objednávku a vlastní období jsou tam také.`,
        '<b>Jazyk faktury.</b> Faktura může být v kterémkoli ze 17 jazyků. Vyberete ho v nastavení, nezávisle na panelu.',
      ],
      faq: [
        ['Je faktura oficiální doklad AliExpressu?', 'Ne. Je sestavená z oficiálních účtenek vašich objednávek, které AliExpress ukazuje u každé objednávky. Zda vám stačí do účetnictví nebo pro DPH, závisí na pravidlech ve vaší zemi; ověřte si to s tím, kdo vám vede účetnictví.'],
        ['Posílá doplněk moje objednávky někam?', `Ne. Běží jen ve vašem prohlížeči, váš účet čte jen tehdy, když ho používáte, a nic nikam neposílá. Více v <a href="${REPO}/blob/main/PRIVACY.md">zásadách ochrany soukromí</a> (anglicky).`],
        ['Nenajde moji platbu.', `Zadejte přesnou částku v měně vašeho účtu na AliExpressu a přidejte datum platby. Pokud to stále nejde, napište nám na <a href="${BOARD}">nástěnku nápadů a problémů</a>.`],
      ],
      ctaTitle: 'Vyzkoušejte to u příští platby',
    },
    footer: {
      disclaimer: 'Souhrnná faktura pro AliExpress (Combined Invoice for AliExpress) není spojena s AliExpressem ani se společností Alibaba.',
      guide: 'Návod', privacy: 'Ochrana soukromí', source: 'Zdrojový kód', changelog: 'Seznam změn', board: 'Nápady a problémy',
    },
  }),

  de: (u, s) => ({
    label: 'Deutsch',
    ogLocale: 'de_DE',
    guideSlug: 'eine-rechnung-fuer-mehrere-aliexpress-bestellungen',
    nav: { guide: 'Anleitung', faq: 'Fragen' },
    store: { chrome: 'Zu Chrome hinzufügen', firefox: 'Zu Firefox hinzufügen', edge: 'Microsoft Edge', soon: 'bald bei Edge Add-ons' },
    alt: {
      orders: 'Das Panel auf der AliExpress-Seite „Meine Bestellungen“: drei angehakte Bestellungen, der Bankbetrag 37,70 € und die Meldung, dass die Summe stimmt.',
      invoice: 'Die Rechnung aus den drei Bestellungen mit dem Panel links und einem grünen Haken, dass die Summe zum Bankbetrag passt.',
      batch: 'Mehrere Zahlungen auf einmal: drei Zeilen aus dem Kontoauszug, jeweils mit den gefundenen Bestellungen.',
      month: 'Rechnungen für einen Monat: die Zahlungen im November, mit dem Kontoauszug abgeglichen, eine davon bereits mit Rechnung, und die Schaltfläche zum Speichern jeder Rechnung als PDF.',
    },
    home: {
      title: 'Eine Rechnung für mehrere AliExpress-Bestellungen - Sammelrechnung',
      description: 'Kostenlose Erweiterung für Chrome, Edge und Firefox: AliExpress-Bestellungen einer Kartenzahlung auf einer Rechnung, passend zum Kontoauszug. PDF, CSV, ISDOC.',
      h1: 'Eine Rechnung für mehrere AliExpress-Bestellungen',
      lead: 'Ein Einkauf bei AliExpress wird oft zu mehreren Bestellungen bei verschiedenen Shops, auf dem Kontoauszug steht aber nur eine Kartenzahlung. Die Sammelrechnung für AliExpress fasst alle Bestellungen dieser Zahlung auf einer Rechnung zusammen, und die Summe stimmt auf den Cent mit dem abgebuchten Betrag überein.',
      note: 'Kostenlos und quelloffen. Ohne Konto, ohne Werbung, ohne Tracking.',
      heroCaption: 'Drei Bestellungen einer Kartenzahlung, gefunden über den Bankbetrag.',
      howTitle: 'So funktioniert es',
      steps: [
        `<b>Öffnen Sie „Meine Bestellungen“</b> bei AliExpress. Die Erweiterung fügt jeder Bestellung ein Kästchen hinzu und zeigt ein kleines Panel.`,
        `<b>Geben Sie den Bankbetrag ein</b>, auf Wunsch auch das Zahlungsdatum, und klicken Sie auf ${u('panel.find')}. Oder haken Sie die Bestellungen selbst an.`,
        `<b>Klicken Sie auf ${u('panel.create')}.</b> Die Rechnung enthält jede Bestellung mit Positionen, Versand, Rabatten, Gebühren und MwSt. und vergleicht die Summe mit dem Bankbetrag.`,
        `<b>Speichern Sie sie als PDF</b> oder laden Sie sie als CSV oder ISDOC für Ihre Buchhaltungssoftware herunter.`,
      ],
      guideLink: 'Schritt-für-Schritt-Anleitung mit Tipps',
      matchTitle: 'Beträge, auf die Sie sich verlassen können',
      matchText: 'Alle Beträge stammen aus dem offiziellen Beleg jeder Bestellung, also aus denselben Daten, die AliExpress zu jeder Bestellung anzeigt, und nicht aus einer Schätzung dessen, was auf der Seite steht. Summenzeilen, die AliExpress doppelt anzeigt, symbolische Versandkosten, die nicht berechnet werden, und Bestellungen, die in der Liste fehlen, berücksichtigt die Erweiterung für Sie.',
      invoiceCaption: 'Die Rechnung prüft sich selbst gegen den Bankbetrag. Mengen und Preise lassen sich direkt darauf ändern.',
      featuresTitle: 'Alles, was die Buchhaltung braucht',
      features: [
        ['Mehrere Zahlungen auf einmal', 'Fügen Sie Beträge und Daten aus dem Kontoauszug ein, eine Zahlung pro Zeile, und erhalten Sie zu jeder Zahlung eine Rechnung.'],
        ['Rechnungen für einen Monat', 'Alle Bestellungen eines Monats, eines Quartals oder eines Jahres auf einmal: eine Rechnung pro Zahlung, Gutschriften für Erstattungen und ein Abgleich mit dem Kontoauszug, jede Rechnung als eigenes PDF.'],
        ['Export als CSV und ISDOC', 'Eine Tabelle für Excel oder elektronische ISDOC-Rechnungen für tschechische und slowakische Buchhaltungssoftware.'],
        ['Gutschriften', 'Erstattete Bestellungen erhalten eine Gutschrift aus denselben Belegen.'],
        ['Änderungen auf der Rechnung', 'Ändern Sie Menge, Preis oder Gebühr oder fügen Sie eine Zeile von Hand hinzu. Summen und MwSt. werden neu berechnet.'],
        ['17 Sprachen', 'Panel und Rechnung in 17 Sprachen, jeweils getrennt einstellbar. Auf Wunsch mit Ihrem Logo, Produktbildern und Bestelldaten.'],
      ],
      privacyTitle: 'Ihre Daten bleiben in Ihrem Browser',
      privacyText: 'Die Erweiterung liest nur Ihr eigenes angemeldetes AliExpress-Konto und nur dann, wenn Sie sie benutzen. Sie hat keinen Server, sendet keine Ihrer Daten und verwendet weder Analysedienste noch Affiliate-Links. Auch diese Website verwendet keine Cookies und kein Tracking.',
      privacyLink: 'Datenschutzerklärung (auf Englisch)',
      faqTitle: 'Fragen',
      faq: [
        ['Ist die Erweiterung kostenlos?', 'Ja. Sie ist kostenlos und quelloffen (MIT-Lizenz), ohne Bezahlversion und ohne Konto.'],
        ['Gibt AliExpress nicht selbst eine Rechnung für mehrere Bestellungen?', 'AliExpress stellt für jede Bestellung einen eigenen Beleg aus. Wird ein Einkauf auf Bestellungen bei mehreren Shops aufgeteilt, haben Sie mehrere Belege, aber nur eine Zahlung auf dem Kontoauszug. Die Erweiterung fasst sie auf einer Rechnung zusammen.'],
        ['Kann ich die Rechnung für die Buchhaltung verwenden?', 'Die Rechnung wird aus den Daten Ihrer AliExpress-Bestellungen zusammengestellt. Ob sie für Ihre Buchhaltung oder die Umsatzsteuer genügt, hängt von den Regeln in Ihrem Land ab. Fragen Sie im Zweifel Ihre Steuerberatung.'],
        ['In welchen Browsern funktioniert sie?', 'In Chrome und Edge ab Version 131 und in Firefox ab Version 142, auf dem Computer.', 'Solange sie noch nicht bei Microsoft Edge Add-ons erschienen ist, lässt sie sich in Edge aus dem Chrome Web Store installieren.'],
        ['Etwas funktioniert nicht oder fehlt?', `Schreiben Sie es auf das <a href="${BOARD}">Board für Ideen und Probleme</a>. Dort können Sie ohne Konto Ideen und Probleme melden und darüber abstimmen.`],
      ],
      ctaTitle: 'Jetzt kostenlos installieren',
    },
    guide: {
      title: 'So bekommen Sie eine Rechnung für mehrere AliExpress-Bestellungen',
      description: 'AliExpress teilt einen Einkauf in mehrere Bestellungen mit eigenen Belegen auf. So machen Sie daraus Schritt für Schritt eine Rechnung, die zum Bankbetrag passt.',
      intro: 'Sie haben einmal bezahlt, aber AliExpress zeigt mehrere Bestellungen, eine für jeden Shop im Warenkorb. Jede Bestellung hat einen eigenen Beleg, auf dem Kontoauszug steht dagegen eine einzige Kartenzahlung. Für die Buchhaltung brauchen Sie meist einen Beleg pro Zahlung, dessen Summe zum Bankbetrag passt. Diese Anleitung zeigt, wie Sie ihn in wenigen Minuten bekommen.',
      whyTitle: 'Warum aus einer Zahlung mehrere Bestellungen werden',
      why: 'AliExpress legt für jeden Shop, bei dem Sie kaufen, eine eigene Bestellung an. Die Bestellungen werden zusammen bezahlt, daher zeigt die Bank einen Betrag, doch jede Bestellung hat ihre eigene Nummer, ihren eigenen Beleg und ihre eigene Summe. Sie von Hand zusammenzurechnen dauert, und Gutscheine, Shop-Rabatte und Versand werden so auf die Bestellungen verteilt, dass man leicht den Überblick verliert.',
      needTitle: 'Was Sie brauchen',
      need: ['Einen Computer mit Chrome, Edge oder Firefox.', 'Ihr AliExpress-Konto.', 'Die Zahlung aus dem Kontoauszug: den Betrag und am besten auch das Datum.'],
      stepsTitle: 'Schritt für Schritt',
      steps: [
        ['1. Erweiterung installieren', ['Installieren Sie die Sammelrechnung für AliExpress aus dem Chrome Web Store oder von Firefox Add-ons. Sie ist kostenlos und braucht kein Konto.']],
        ['2. „Meine Bestellungen“ öffnen', [`Melden Sie sich bei AliExpress an und öffnen Sie <a href="${MY_ORDERS}">Meine Bestellungen</a>. Unten rechts erscheint ein Panel, und jede Bestellung bekommt ein Kästchen ${u('pick.label')}.`]],
        ['3. Ihre Firma eintragen', [`Klicken Sie neben ${u('panel.invoiceTo')} auf ${u('panel.edit')} und tragen Sie die Firma ein, auf die die Rechnung lauten soll: Name, Adresse, ${s['opt.f.ico']}, ${s['opt.f.dic']} und ${s['opt.f.icdph']}. Das ist nur einmal nötig, und Sie können weitere Firmen hinzufügen.`]],
        ['4. Die Bestellungen der Zahlung finden', [
          `Geben Sie den Betrag aus dem Kontoauszug in das Feld ${u('panel.bankAmount')} ein und, falls bekannt, das ${u('panel.paymentDate')}. Klicken Sie auf ${u('panel.find')}. Die Erweiterung findet die Bestellungen eines Tages, deren Summe genau diesem Betrag entspricht. Mit Datum sucht sie auch 1 bis 3 Tage davor, weil Banken Kartenzahlungen oft später buchen, und sie lädt ältere Bestellungen selbst nach.`,
          `Sie können die Bestellungen auch selbst anhaken. Sobald die Summe zum Bankbetrag passt, zeigt das Panel ${u('sum.match')}.`,
        ], 'orders'],
        ['5. Rechnung erstellen und prüfen', [
          `Klicken Sie auf ${u('panel.create')}. Die Rechnung öffnet sich in einem neuen Tab mit allen Bestellungen, ihren Positionen, Mengen und Preisen, Versand, Rabatten und Gebühren sowie einer MwSt.-Übersicht am Ende. Eine grüne Zeile bestätigt, dass die Summe zum Bankbetrag passt.`,
          'Muss etwas geändert werden, klicken Sie auf der Rechnung auf eine Menge, einen Preis oder einen Betrag und geben Sie einen neuen Wert ein. Bestellsumme und MwSt. werden neu berechnet.',
        ], 'invoice'],
        ['6. Als PDF speichern oder exportieren', [`Klicken Sie auf ${u('inv.print')} und wählen Sie als Drucker ${u('inv.savePdf')}. Für Buchhaltungssoftware nutzen Sie ${u('inv.exportCsv')} oder ${u('inv.exportIsdoc')}.`]],
      ],
      tipsTitle: 'Tipps',
      tips: [
        `<b>Mehrere Zahlungen auf einmal.</b> Öffnen Sie im Panel ${u('batch.title')} und fügen Sie Zeilen aus dem Kontoauszug ein, eine Zahlung pro Zeile, zum Beispiel <code>${esc(s['batch.example'])}</code>. Die Erweiterung findet die Bestellungen jeder Zahlung, und ${u('batch.createOne')} legt alle Rechnungen in ein PDF, jede auf einer eigenen Seite.`,
        `<b>Eine Bestellung fehlt in der Liste.</b> AliExpress lässt manchmal Bestellungen in der Liste aus. Geben Sie die Bestellnummer aus der Bestätigungs-E-Mail unter ${u('panel.missing')} ein und klicken Sie auf ${u('panel.add')}. Mit einem Zahlungsdatum ergänzt die Erweiterung solche Bestellungen auch selbst.`,
        `<b>Geld zurückerhalten.</b> Wurde eine Bestellung erstattet, wechselt die Rechnungsseite zu ${u('inv.typeCredit')}.`,
        `<b>Nur eine Bestellung.</b> Klicken Sie neben der Bestellung auf ${u('pick.one')} oder auf der Detailseite auf ${u('detail.create')}.`,
        `<b>Rechnungen für einen Monat.</b> Öffnen Sie ${u('month.title')}, wählen Sie einen Monat, ein Quartal oder ein Jahr und klicken Sie auf ${u('month.load')}. Die Erweiterung legt die Bestellungen jeder Zahlung auf eine Rechnung und erstellt Gutschriften für Erstattungen. Fügen Sie die Zeilen Ihres Kontoauszugs ein, um jede Zahlung zu prüfen, und klicken Sie dann auf ${u('inv.saveEach')}: Der Druckdialog öffnet sich nacheinander für jede Rechnung, und jedes PDF erhält einen Namen nach seinem Datum. Eine Rechnung pro Tag oder pro Bestellung und ein eigener Zeitraum sind dort ebenfalls möglich.`,
        '<b>Sprache der Rechnung.</b> Die Rechnung kann in jeder der 17 Sprachen erstellt werden. Sie stellen sie in den Einstellungen getrennt vom Panel ein.',
      ],
      faq: [
        ['Ist die Rechnung ein offizielles Dokument von AliExpress?', 'Nein. Sie wird aus den offiziellen Belegen Ihrer Bestellungen zusammengestellt, die AliExpress zu jeder Bestellung anzeigt. Ob sie für Ihre Buchhaltung oder die Umsatzsteuer genügt, hängt von den Regeln in Ihrem Land ab; fragen Sie im Zweifel Ihre Steuerberatung.'],
        ['Sendet die Erweiterung meine Bestellungen irgendwohin?', `Nein. Sie läuft nur in Ihrem Browser, liest Ihr Konto nur, während Sie sie benutzen, und sendet nichts. Mehr dazu in der <a href="${REPO}/blob/main/PRIVACY.md">Datenschutzerklärung</a> (auf Englisch).`],
        ['Sie findet meine Zahlung nicht.', `Geben Sie den genauen Betrag in der Währung Ihres AliExpress-Kontos ein und ergänzen Sie das Zahlungsdatum. Klappt es dann immer noch nicht, schreiben Sie uns auf dem <a href="${BOARD}">Board für Ideen und Probleme</a>.`],
      ],
      ctaTitle: 'Probieren Sie es bei der nächsten Zahlung aus',
    },
    footer: {
      disclaimer: 'Die Sammelrechnung für AliExpress (Combined Invoice for AliExpress) steht in keiner Verbindung zu AliExpress oder Alibaba.',
      guide: 'Anleitung', privacy: 'Datenschutz', source: 'Quellcode', changelog: 'Änderungen', board: 'Ideen und Probleme',
    },
  }),

  pl: (u, s) => ({
    label: 'Polski',
    ogLocale: 'pl_PL',
    guideSlug: 'jedna-faktura-za-kilka-zamowien-z-aliexpress',
    nav: { guide: 'Poradnik', faq: 'Pytania' },
    store: { chrome: 'Dodaj do Chrome', firefox: 'Dodaj do Firefoksa', edge: 'Microsoft Edge', soon: 'wkrótce w Edge Add-ons' },
    alt: {
      orders: 'Panel na stronie Moje zamówienia na AliExpress: trzy zaznaczone zamówienia, kwota z banku 37,70 € i komunikat, że suma się zgadza.',
      invoice: 'Faktura z trzech zamówień z panelem po lewej i zielonym potwierdzeniem, że suma zgadza się z kwotą z banku.',
      batch: 'Kilka płatności naraz: trzy wiersze z wyciągu z banku, przy każdym znalezione zamówienia.',
      month: 'Faktury za miesiąc: listopadowe płatności porównane z wyciągiem z banku, jedna z nich już z fakturą, i przycisk do zapisania każdej faktury jako PDF.',
    },
    home: {
      title: 'Jedna faktura za kilka zamówień z AliExpress - Zbiorcza faktura',
      description: 'Darmowe rozszerzenie do Chrome, Edge i Firefoksa. Zamówienia z AliExpress opłacone jedną płatnością łączy w jedną fakturę zgodną z kwotą z banku. PDF, CSV, ISDOC.',
      h1: 'Jedna faktura za kilka zamówień z AliExpress',
      lead: 'Jeden zakup na AliExpress często dzieli się na kilka zamówień z różnych sklepów, a w banku widać jedną płatność kartą. Zbiorcza faktura dla AliExpress łączy wszystkie zamówienia tej płatności w jedną fakturę, a jej suma zgadza się co do grosza z kwotą pobraną z karty.',
      note: 'Za darmo i z otwartym kodem źródłowym. Bez konta, bez reklam, bez śledzenia.',
      heroCaption: 'Trzy zamówienia jednej płatności kartą, znalezione według kwoty z banku.',
      howTitle: 'Jak to działa',
      steps: [
        `<b>Otwórz Moje zamówienia</b> na AliExpress. Rozszerzenie dodaje do każdego zamówienia pole wyboru i pokazuje mały panel.`,
        `<b>Wpisz kwotę z banku</b>, ewentualnie także datę płatności, i kliknij ${u('panel.find')}. Zamówienia możesz też zaznaczyć ręcznie.`,
        `<b>Kliknij ${u('panel.create')}.</b> Faktura zawiera każde zamówienie z pozycjami, wysyłką, rabatami, opłatami i VAT oraz porównuje sumę z kwotą z banku.`,
        `<b>Zapisz ją jako PDF</b> albo pobierz jako CSV lub ISDOC do programu księgowego.`,
      ],
      guideLink: 'Szczegółowy poradnik ze wskazówkami',
      matchTitle: 'Kwoty, którym możesz zaufać',
      matchText: 'Wszystkie kwoty pochodzą z oficjalnego paragonu każdego zamówienia, czyli z tych samych danych, które AliExpress pokazuje przy każdym zamówieniu, a nie ze zgadywania, co jest na stronie. Wiersze podsumowania, które AliExpress pokazuje dwa razy, symboliczną wysyłkę, która nie jest pobierana, i zamówienia pominięte na liście rozszerzenie obsłuży za ciebie.',
      invoiceCaption: 'Faktura sama porównuje się z kwotą z banku. Ilości i ceny można zmienić bezpośrednio na niej.',
      featuresTitle: 'Wszystko, czego potrzebuje księgowość',
      features: [
        ['Kilka płatności naraz', 'Wklej kwoty i daty z wyciągu, jedna płatność w wierszu, a do każdej płatności dostaniesz jedną fakturę.'],
        ['Faktury za miesiąc', 'Wszystkie zamówienia z miesiąca, kwartału lub roku naraz: jedna faktura na płatność, faktury korygujące do zwrotów i porównanie z wyciągiem z banku, każda faktura w osobnym pliku PDF.'],
        ['Eksport do CSV i ISDOC', 'Tabela do Excela albo faktury elektroniczne ISDOC dla czeskich i słowackich programów księgowych.'],
        ['Faktury korygujące', 'Zwrócone zamówienia dostają fakturę korygującą z tych samych paragonów.'],
        ['Zmiany na fakturze', 'Zmień ilość, cenę albo opłatę lub dodaj wiersz ręcznie. Sumy i VAT zostaną przeliczone.'],
        ['17 języków', 'Panel i faktura w 17 językach, każdy ustawiany osobno. Jeśli chcesz, także twoje logo, zdjęcia produktów i daty zamówień.'],
      ],
      privacyTitle: 'Twoje dane zostają w przeglądarce',
      privacyText: 'Rozszerzenie odczytuje tylko twoje własne zalogowane konto AliExpress i tylko wtedy, gdy z niego korzystasz. Nie ma serwera, nigdzie nie wysyła twoich danych i nie używa analityki ani linków afiliacyjnych. Ta strona też nie używa plików cookie ani śledzenia.',
      privacyLink: 'Polityka prywatności (po angielsku)',
      faqTitle: 'Pytania',
      faq: [
        ['Czy rozszerzenie jest darmowe?', 'Tak. Jest darmowe i ma otwarty kod źródłowy na licencji MIT, bez płatnej wersji i bez zakładania konta.'],
        ['Czy AliExpress nie wystawia jednej faktury za kilka zamówień?', 'AliExpress wystawia paragon do każdego zamówienia osobno. Gdy jeden zakup dzieli się na zamówienia z kilku sklepów, masz kilka paragonów, ale na wyciągu jedną płatność. Rozszerzenie łączy je w jedną fakturę.'],
        ['Czy mogę użyć faktury w księgowości?', 'Faktura jest tworzona z danych twoich zamówień na AliExpress. Czy wystarczy do księgowości lub rozliczenia VAT, zależy od przepisów w twoim kraju, więc sprawdź to z księgowym.'],
        ['W jakich przeglądarkach działa?', 'W Chrome i Edge od wersji 131 oraz w Firefoksie od wersji 142, na komputerze.', 'Dopóki nie pojawi się w Microsoft Edge Add-ons, w Edge można je zainstalować z Chrome Web Store.'],
        ['Coś nie działa albo czegoś brakuje?', `Napisz o tym na <a href="${BOARD}">tablicy pomysłów i problemów</a>. Możesz tam bez konta zgłaszać pomysły i problemy oraz na nie głosować.`],
      ],
      ctaTitle: 'Zainstaluj za darmo',
    },
    guide: {
      title: 'Jak dostać jedną fakturę za kilka zamówień z AliExpress',
      description: 'AliExpress dzieli jeden zakup na kilka zamówień, każde z osobnym paragonem. Krok po kroku: jak zrobić z nich jedną fakturę zgodną z kwotą z banku.',
      intro: 'Płatność była jedna, ale AliExpress pokazuje kilka zamówień, po jednym dla każdego sklepu w koszyku. Każde zamówienie ma własny paragon, a na wyciągu z banku jest jedna płatność kartą. Do księgowości zwykle potrzebujesz jednego dokumentu na płatność, z kwotą zgodną z bankiem. Ten poradnik pokazuje, jak go dostać w kilka minut.',
      whyTitle: 'Dlaczego z jednej płatności robi się kilka zamówień',
      why: 'AliExpress tworzy osobne zamówienie dla każdego sklepu, w którym kupujesz. Zamówienia są opłacane razem, więc bank pokazuje jedną kwotę, ale każde zamówienie ma własny numer, paragon i sumę. Ręczne sumowanie zajmuje czas, a kupony, rabaty sklepów i wysyłka są rozdzielane między zamówienia w sposób trudny do prześledzenia.',
      needTitle: 'Czego potrzebujesz',
      need: ['Komputera z przeglądarką Chrome, Edge albo Firefox.', 'Swojego konta AliExpress.', 'Płatności z wyciągu z banku: kwoty, a najlepiej także daty.'],
      stepsTitle: 'Krok po kroku',
      steps: [
        ['1. Zainstaluj rozszerzenie', ['Dodaj rozszerzenie Zbiorcza faktura dla AliExpress z Chrome Web Store albo z Firefox Add-ons. Jest darmowe i nie wymaga konta.']],
        ['2. Otwórz Moje zamówienia', [`Zaloguj się na AliExpress i otwórz <a href="${MY_ORDERS}">Moje zamówienia</a>. W prawym dolnym rogu pojawi się panel, a przy każdym zamówieniu pole ${u('pick.label')}.`]],
        ['3. Wpisz swoją firmę', [`Kliknij ${u('panel.edit')} obok ${u('panel.invoiceTo')} i wpisz firmę, na którą ma być faktura: nazwę, adres, ${s['opt.f.ico']}, ${s['opt.f.dic']} i ${s['opt.f.icdph']}. Robisz to tylko raz i możesz dodać więcej firm.`]],
        ['4. Znajdź zamówienia płatności', [
          `Wpisz kwotę z wyciągu w pole ${u('panel.bankAmount')}, a jeśli ją znasz, także ${u('panel.paymentDate')}. Kliknij ${u('panel.find')}. Rozszerzenie znajdzie zamówienia z jednego dnia, których suma jest dokładnie równa tej kwocie. Z datą szuka też od 1 do 3 dni wcześniej, bo banki często księgują płatności kartą później, a starsze zamówienia wczytuje samo.`,
          `Zamówienia możesz też zaznaczyć ręcznie. Gdy ich suma zgadza się z kwotą z banku, panel pokaże ${u('sum.match')}.`,
        ], 'orders'],
        ['5. Utwórz i sprawdź fakturę', [
          `Kliknij ${u('panel.create')}. Faktura otworzy się w nowej karcie ze wszystkimi zamówieniami, ich pozycjami, ilościami i cenami, wysyłką, rabatami i opłatami oraz podsumowaniem VAT na końcu. Zielony wiersz potwierdza, że suma zgadza się z kwotą z banku.`,
          'Jeśli coś trzeba zmienić, kliknij ilość, cenę albo kwotę na fakturze i wpisz nową wartość. Suma zamówienia i VAT zostaną przeliczone.',
        ], 'invoice'],
        ['6. Zapisz ją jako PDF albo wyeksportuj', [`Kliknij ${u('inv.print')} i jako drukarkę wybierz ${u('inv.savePdf')}. Do programu księgowego użyj ${u('inv.exportCsv')} albo ${u('inv.exportIsdoc')}.`]],
      ],
      tipsTitle: 'Wskazówki',
      tips: [
        `<b>Kilka płatności naraz.</b> Otwórz w panelu ${u('batch.title')} i wklej wiersze z wyciągu, jedna płatność w wierszu, na przykład <code>${esc(s['batch.example'])}</code>. Rozszerzenie znajdzie zamówienia każdej płatności, a ${u('batch.createOne')} umieści wszystkie faktury w jednym pliku PDF, każdą na osobnej stronie.`,
        `<b>Zamówienia brakuje na liście.</b> AliExpress czasem pomija zamówienia na liście. Wpisz numer zamówienia z e-maila z potwierdzeniem w pole ${u('panel.missing')} i kliknij ${u('panel.add')}. Z datą płatności rozszerzenie uzupełnia takie zamówienia także samo.`,
        `<b>Zwrot pieniędzy.</b> Gdy za zamówienie dostaniesz zwrot, strona faktury przełączy się na ${u('inv.typeCredit')}.`,
        `<b>Tylko jedno zamówienie.</b> Kliknij ${u('pick.one')} przy zamówieniu albo ${u('detail.create')} na stronie jego szczegółów.`,
        `<b>Faktury za miesiąc.</b> Otwórz ${u('month.title')}, wybierz miesiąc, kwartał lub rok i kliknij ${u('month.load')}. Rozszerzenie umieści zamówienia każdej płatności na jednej fakturze i przygotuje faktury korygujące do zwrotów. Wklej wiersze z wyciągu z banku, aby sprawdzić każdą płatność, a potem kliknij ${u('inv.saveEach')}: okno drukowania otworzy się kolejno dla każdej faktury, a każdy plik PDF dostanie nazwę według daty. Jedna faktura na dzień albo na zamówienie i własny okres też są tam do wyboru.`,
        '<b>Język faktury.</b> Faktura może być w dowolnym z 17 języków. Wybierasz go w ustawieniach, niezależnie od panelu.',
      ],
      faq: [
        ['Czy faktura jest oficjalnym dokumentem AliExpress?', 'Nie. Jest tworzona z oficjalnych paragonów twoich zamówień, które AliExpress pokazuje przy każdym zamówieniu. Czy wystarczy do księgowości lub rozliczenia VAT, zależy od przepisów w twoim kraju; sprawdź to z księgowym.'],
        ['Czy rozszerzenie gdzieś wysyła moje zamówienia?', `Nie. Działa tylko w twojej przeglądarce, odczytuje twoje konto tylko wtedy, gdy z niego korzystasz, i niczego nie wysyła. Więcej w <a href="${REPO}/blob/main/PRIVACY.md">polityce prywatności</a> (po angielsku).`],
        ['Nie znajduje mojej płatności.', `Wpisz dokładną kwotę w walucie swojego konta AliExpress i dodaj datę płatności. Jeśli nadal nie działa, napisz na <a href="${BOARD}">tablicy pomysłów i problemów</a>.`],
      ],
      ctaTitle: 'Wypróbuj przy następnej płatności',
    },
    footer: {
      disclaimer: 'Zbiorcza faktura dla AliExpress (Combined Invoice for AliExpress) nie jest powiązana z AliExpress ani z Alibaba.',
      guide: 'Poradnik', privacy: 'Prywatność', source: 'Kod źródłowy', changelog: 'Lista zmian', board: 'Pomysły i problemy',
    },
  }),
};

const T = {};
for (const lang of LANGS) {
  const s = I.STRINGS[lang];
  const u = (key) => {
    if (typeof s[key] !== 'string') throw new Error(`no text ${key} in ${lang}`);
    return `<span class="ui">${esc(s[key])}</span>`;
  };
  T[lang] = Object.assign({ name: s.storeName }, TEXTS[lang](u, s));
}

// ---------------------------------------------------------------- pages

/** Path of a page from the root of the site, '' for the English home page. */
function pathOf(lang, page) {
  return (lang === 'en' ? '' : lang + '/') + (page === 'guide' ? T[lang].guideSlug + '/' : '');
}

function storeButtons(lang) {
  const t = T[lang].store;
  const edge = STORE.edge
    ? `<a class="store" href="${STORE.edge}">${t.edge}<small>Microsoft Edge Add-ons</small></a>`
    : `<span class="store soon">${t.edge}<small>${t.soon}</small></span>`;
  return `<div class="stores">
      <a class="store" href="${STORE.chrome}">${t.chrome}<small>Chrome Web Store</small></a>
      <a class="store" href="${STORE.firefox}">${t.firefox}<small>Firefox Add-ons</small></a>
      ${edge}
    </div>`;
}

function figure(lang, base, name, caption, eager) {
  return `<figure class="shot"><img src="${base}img/${lang}-${name}.png" width="1280" height="800"${eager ? '' : ' loading="lazy"'} alt="${esc(T[lang].alt[name])}">${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
}

function faqList(items) {
  return items.map(([q, a, edgeHint]) => `<details><summary>${q}</summary><p>${a}${edgeHint && !STORE.edge ? ' ' + edgeHint : ''}</p></details>`).join('\n      ');
}

function layout(lang, page, { title, description, body, jsonLd }) {
  const t = T[lang];
  const here = pathOf(lang, page);
  const base = '../'.repeat(here.split('/').length - 1);
  const link = (l, p) => base + pathOf(l, p) || './';
  const alternates = LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${SITE + pathOf(l, page)}">`)
    .concat(`<link rel="alternate" hreflang="x-default" href="${SITE + pathOf('en', page)}">`).join('\n');
  const langs = LANGS.map((l) => (l === lang
    ? `<b title="${T[l].label}">${l.toUpperCase()}</b>`
    : `<a href="${link(l, page)}" hreflang="${l}" lang="${l}" title="${T[l].label}">${l.toUpperCase()}</a>`)).join('');
  const f = t.footer;
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE + here}">
${alternates}
<meta property="og:type" content="website">
<meta property="og:site_name" content="Combined Invoice for AliExpress">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE + here}">
<meta property="og:image" content="${SITE}img/${lang}-invoice.png">
<meta property="og:locale" content="${t.ogLocale}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#e62e04">
<link rel="icon" href="${base}icon.png" type="image/png">
<link rel="stylesheet" href="${base}style.css">
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>\n` : ''}</head>
<body>
<header class="top">
  <div class="wrap">
    <a class="brand" href="${link(lang, 'home')}"><img src="${base}icon.png" width="32" height="32" alt="">${esc(t.name)}</a>
    <nav>
      <a href="${link(lang, 'guide')}">${t.nav.guide}</a>
      <a href="${link(lang, 'home')}#faq">${t.nav.faq}</a>
      <span class="langs">${langs}</span>
    </nav>
  </div>
</header>
<main>
${body}
</main>
<footer>
  <div class="wrap">
    <nav>
      <a href="${link(lang, 'guide')}">${f.guide}</a>
      <a href="${REPO}/blob/main/PRIVACY.md">${f.privacy}</a>
      <a href="${REPO}">${f.source}</a>
      <a href="${REPO}/blob/main/CHANGELOG.md">${f.changelog}</a>
      <a href="${BOARD}">${f.board}</a>
    </nav>
    <p>${f.disclaimer} MIT License.</p>
  </div>
</footer>
</body>
</html>
`;
}

function home(lang) {
  const t = T[lang];
  const h = t.home;
  const base = lang === 'en' ? '' : '../';
  const body = `
  <section class="hero wrap">
    <div>
      <h1>${h.h1}</h1>
      <p class="lead">${h.lead}</p>
      ${storeButtons(lang)}
      <p class="note">${h.note}</p>
    </div>
    ${figure(lang, base, 'orders', h.heroCaption, true)}
  </section>

  <section class="wrap" id="how">
    <h2>${h.howTitle}</h2>
    <ol class="steps">
      ${h.steps.map((st) => `<li>${st}</li>`).join('\n      ')}
    </ol>
    <p class="more"><a href="${base}${pathOf(lang, 'guide')}">${h.guideLink} &rarr;</a></p>
  </section>

  <section class="wrap split">
    ${figure(lang, base, 'invoice', h.invoiceCaption)}
    <div>
      <h2>${h.matchTitle}</h2>
      <p>${h.matchText}</p>
    </div>
  </section>

  <section class="wrap" id="features">
    <h2>${h.featuresTitle}</h2>
    <div class="grid">
      ${h.features.map(([title, text]) => `<div class="card"><h3>${title}</h3><p>${text}</p></div>`).join('\n      ')}
    </div>
  </section>

  <section class="wrap narrow" id="privacy">
    <h2>${h.privacyTitle}</h2>
    <p>${h.privacyText} <a href="${REPO}/blob/main/PRIVACY.md">${h.privacyLink}</a></p>
  </section>

  <section class="wrap narrow" id="faq">
    <h2>${h.faqTitle}</h2>
    ${faqList(h.faq)}
  </section>

  <section class="wrap">
    <div class="cta">
      <h2>${h.ctaTitle}</h2>
      ${storeButtons(lang)}
    </div>
  </section>`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: t.name,
    alternateName: lang === 'en' ? undefined : 'Combined Invoice for AliExpress',
    description: h.description,
    url: SITE + pathOf(lang, 'home'),
    inLanguage: lang,
    applicationCategory: 'BrowserApplication',
    operatingSystem: 'Chrome, Microsoft Edge, Firefox',
    installUrl: STORE.chrome,
    license: 'https://opensource.org/license/mit',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
  };
  return layout(lang, 'home', { title: h.title, description: h.description, body, jsonLd });
}

function guide(lang) {
  const t = T[lang];
  const g = t.guide;
  const base = lang === 'en' ? '../' : '../../';
  const steps = g.steps.map(([title, paragraphs, fig]) => `
    <h3>${title}</h3>
    ${paragraphs.map((p) => `<p>${p}</p>`).join('\n    ')}${fig ? '\n    ' + figure(lang, base, fig) : ''}`).join('\n');
  const body = `
  <article class="wrap article">
    <h1>${g.title}</h1>
    <p class="lead">${g.intro}</p>
    ${storeButtons(lang)}

    <h2>${g.whyTitle}</h2>
    <p>${g.why}</p>

    <h2>${g.needTitle}</h2>
    <ul>
      ${g.need.map((n) => `<li>${n}</li>`).join('\n      ')}
    </ul>

    <h2>${g.stepsTitle}</h2>
    ${steps}

    <h2>${g.tipsTitle}</h2>
    <ul class="tips">
      ${g.tips.map((tip) => `<li>${tip}</li>`).join('\n      ')}
    </ul>
    ${figure(lang, base, 'batch')}
    ${figure(lang, base, 'month')}

    <h2>${t.home.faqTitle}</h2>
    ${faqList(g.faq)}

    <div class="cta">
      <h2>${g.ctaTitle}</h2>
      ${storeButtons(lang)}
    </div>
  </article>`;
  return layout(lang, 'guide', { title: g.title, description: g.description, body });
}

function sitemap() {
  const urls = [];
  for (const page of ['home', 'guide']) {
    for (const lang of LANGS) {
      const alt = LANGS.map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${SITE + pathOf(l, page)}"/>`).join('\n');
      urls.push(`  <url>\n    <loc>${SITE + pathOf(lang, page)}</loc>\n${alt}\n  </url>`);
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`;
}

function write(rel, text) {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  console.log('docs/' + rel);
}

if (require.main === module) {
  for (const lang of LANGS) {
    write(pathOf(lang, 'home') + 'index.html', home(lang));
    write(pathOf(lang, 'guide') + 'index.html', guide(lang));
  }
  write('sitemap.xml', sitemap());
  fs.copyFileSync(path.join(ROOT, 'icons', 'icon128.png'), path.join(OUT, 'icon.png'));
  // GitHub Pages serves the files as they are, without Jekyll
  fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
}

module.exports = { LANGS, STORE, T, pathOf, home, guide };
