// Generates _locales/<language>/messages.json (extension name and description in Chrome and the Web Store):
// node tools/make-locales.js
'use strict';
const fs = require('fs');
const path = require('path');
const I = require('../src/i18n.js');

// Chrome has no "pt", only pt_PT / pt_BR
const CHROME_LOCALE = { pt: 'pt_PT' };

// Name in the browser and in the stores: the product name (storeName in src/i18n.js, also used on the invoice page and
// in the ISDOC export), or a variant with the words people search for. The store search finds whole words only:
// "aliexpress" does not find "AliExpresshez" or "AliExpress-számla", and "rechnung" does not find "Sammelrechnung".
// At most 45 characters in every language (Microsoft Edge Add-ons; Firefox Add-ons allows 50, the Chrome Web Store 75).
const NAME = {
  en: 'Combined Invoice Generator for AliExpress',
  hu: 'AliExpress összesítő számla',
  de: 'Rechnung und Sammelrechnung für AliExpress',
  nl: 'Factuur en verzamelfactuur voor AliExpress',
};

const DESCRIPTION = {
  en: 'AliExpress invoice that matches your bank payment to the cent, for one or more orders or a whole month. PDF, CSV, ISDOC.',
  sk: 'Faktúra z AliExpressu, ktorá sedí s platbou z banky na cent, za jednu aj viac objednávok alebo celý mesiac. PDF, CSV, ISDOC.',
  cs: 'Faktura pro AliExpress, která sedí s platbou z banky do haléře, za jednu i více objednávek nebo celý měsíc. PDF, CSV, ISDOC.',
  hu: 'AliExpress összesítő számla: fillérre egyezik a banki fizetéssel, egy vagy több rendelésről vagy egész hónapra. PDF, CSV, ISDOC.',
  pl: 'Faktura AliExpress zgodna co do grosza z płatnością z banku, za jedno lub kilka zamówień albo za cały miesiąc. PDF, CSV, ISDOC.',
  de: 'Rechnung oder Sammelrechnung für AliExpress, die centgenau zur Bankzahlung passt - auch für einen ganzen Monat. PDF, CSV, ISDOC.',
  es: 'Factura de AliExpress que coincide al céntimo con tu pago bancario, para uno o varios pedidos o todo un mes. PDF, CSV, ISDOC.',
  fr: 'Facture AliExpress qui correspond au centime près au paiement bancaire, pour une ou plusieurs commandes ou un mois. PDF, CSV, ISDOC.',
  pt: 'Fatura do AliExpress que corresponde ao pagamento bancário ao cêntimo: uma ou mais encomendas ou um mês inteiro. PDF, CSV, ISDOC.',
  ru: 'Счёт AliExpress, который до копейки совпадает с банковским платежом: за один или несколько заказов или целый месяц. PDF, CSV, ISDOC.',
  ro: 'Factură AliExpress cu totalul plății bancare, exact la cent, pentru una sau mai multe comenzi ori o lună întreagă. PDF, CSV, ISDOC.',
  it: 'Fattura AliExpress che coincide al centesimo con il pagamento bancario, per uno o più ordini o un intero mese. PDF, CSV, ISDOC.',
  nl: 'Factuur voor AliExpress die tot op de cent klopt met je bankbetaling: één of meer bestellingen of een hele maand. PDF, CSV, ISDOC.',
  tr: 'Banka ödemenizle kuruşu kuruşuna eşleşen AliExpress faturası: bir ya da birkaç sipariş veya bütün bir ay için. PDF, CSV, ISDOC.',
  uk: 'Рахунок AliExpress, що до копійки збігається з банківським платежем: за одне чи кілька замовлень або цілий місяць. PDF, CSV, ISDOC.',
  ja: '合計が銀行明細の支払額と端数まで一致するAliExpressの請求書。1件の注文でも複数の注文でも、1か月分でも作成できます。PDF・CSV・ISDOC対応。',
  ko: '합계가 은행 거래 금액과 끝자리까지 일치하는 AliExpress 인보이스. 주문 한 건부터 여러 건, 한 달 치까지 만들 수 있습니다. PDF, CSV, ISDOC.',
};

const ACTION = {
  en: 'open My orders',
  sk: 'otvoriť Moje objednávky',
  cs: 'otevřít Moje objednávky',
  hu: 'Rendeléseim megnyitása',
  pl: 'otwórz Moje zamówienia',
  de: 'Meine Bestellungen öffnen',
  es: 'abrir Mis pedidos',
  fr: 'ouvrir Mes commandes',
  pt: 'abrir As minhas encomendas',
  ru: 'открыть «Мои заказы»',
  ro: 'deschideți Comenzile mele',
  it: 'apri I miei ordini',
  nl: 'Mijn bestellingen openen',
  tr: 'Siparişlerim sayfasını aç',
  uk: 'відкрити «Мої замовлення»',
  ja: '「私の注文」を開く',
  ko: '“내 주문” 열기',
};

const root = path.join(__dirname, '..', '_locales');
for (const { code } of I.LANGS) {
  const name = NAME[code] || I.STRINGS[code].storeName;
  const messages = {
    extName: { message: name },
    extDescription: { message: DESCRIPTION[code] },
    actionTitle: { message: `${name} - ${ACTION[code]}` },
  };
  const dir = path.join(root, CHROME_LOCALE[code] || code);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'messages.json'), JSON.stringify(messages, null, 2) + '\n');
  console.log(path.relative(path.join(__dirname, '..'), path.join(dir, 'messages.json')));
}
