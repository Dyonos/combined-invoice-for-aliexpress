# Combined Invoice for AliExpress

Browser extension for Chrome, Edge and Firefox that puts AliExpress orders paid with one bank payment on one invoice, with a total that matches the amount charged to your card to the cent.

Website and guide in English, Slovak, Czech, German and Polish: https://dyonos.github.io/combined-invoice-for-aliexpress/

![Three orders of one payment ticked on My orders](store/screenshots/1-orders-en.png)

![Invoice created by the extension](store/screenshots/2-invoice-en.png)

## Why

One AliExpress checkout often becomes several orders from different stores, but your bank shows a single card payment. For bookkeeping you want one document per payment. The extension finds the orders behind the payment and builds that document from AliExpress's own order receipts, so the numbers add up.

## Features

- **Tick orders** on the AliExpress "My orders" page or let the extension **find them by the bank amount** (and optionally the payment date, also 1 to 3 days earlier because banks post card payments later). It loads older orders by itself.
- **Several payments at once**: paste the amounts and dates of your bank statement (one payment per line); the extension finds the orders of each payment and opens one invoice per payment.
- **Invoices for a month**: load all orders of a month, a quarter or a year (or of any period) and get one invoice per bank payment, with credit notes for refunded orders. Paste your bank statement and every payment is checked against it. Leave out, split or join payments before the invoices are made, then save each invoice as a PDF of its own, all of them in one PDF, or download them as CSV and ISDOC in one ZIP. Payments that already have an invoice are marked, so nothing is made twice. One invoice per day or per order is an option too.
- **One PDF each, or one PDF for all**: *Save each as PDF* opens the print window for every invoice in turn and names each PDF by its date. Or all invoices of several payments or of a month on one page, each starting on a new printed page, so one print gives one PDF.
- **Export for accounting**: download the shown invoices as CSV (lines and totals) or as ISDOC electronic invoices (the Czech and Slovak standard that accounting software imports).
- **Credit notes** for refunded orders, from the same order receipts.
- **One click per order**: an Invoice button next to every order and on the order detail page.
- **Your choice of details**: company logo, product images, stores, order status and order dates on the invoice, each optional.
- **Changes right on the invoice**: click a quantity, a unit price or a shipping, discount or fee amount and type a new one; the line, the order total and the VAT are calculated again. Add items and fees by hand, rename lines, and undo all changes with one click.
- **Panel where you want it**: on the side next to the invoice, at the top, or hidden with just a print button left.
- **Accurate totals** from the official order receipt (the data behind AliExpress's "Receipt" button): items, shipping, discounts, fees and VAT. Summary lines shown twice, symbolic shipping that is not charged and orders skipped in the order list are handled.
- **Missing orders**: add an order by its number from the confirmation e-mail. With a payment date the extension also fills in orders that AliExpress skipped in the list.
- **Invoice** in any of the 17 languages, set separately from the interface: items, shipping and discounts as separate lines, or spread into item prices. Several customer companies (company ID, tax ID, VAT ID), optional notes for goods from an EU warehouse and for shipping without tracking, print or save as PDF without browser header and footer.
- **Interface in 17 languages**: English, German, French, Spanish, Italian, Portuguese, Dutch, Polish, Czech, Slovak, Hungarian, Romanian, Ukrainian, Russian, Turkish, Japanese, Korean.
- **Private**: runs only in your browser, reads only your own signed-in account, sends none of your data anywhere (it downloads ECB exchange rates when a document needs them), no affiliate links. See [PRIVACY.md](PRIVACY.md).

## Install

- **Chrome Web Store**: [Combined Invoice for AliExpress](https://chromewebstore.google.com/detail/combined-invoice-for-alie/ajnecbhkoohhidmgjphfdgeahjhmhfab)
- **Firefox Add-ons**: [Combined Invoice for AliExpress](https://addons.mozilla.org/firefox/addon/combined-invoice-aliexpress/)
- **Microsoft Edge Add-ons**: [Combined Invoice for AliExpress](https://microsoftedge.microsoft.com/addons/detail/ahbokcigmmheiandpfhdnnfckdkpodmf)
- **From source in Chrome or Edge**: download this repository, open `chrome://extensions` (in Edge `edge://extensions`), turn on *Developer mode*, click *Load unpacked* and select the folder. Requires Chrome or Edge 131 or newer.
- **From source in Firefox**: run `node tools/build-store.js`, open `about:debugging#/runtime/this-firefox`, click *Load Temporary Add-on…* and select `dist/combined-invoice-for-aliexpress-<version>-firefox.zip`. Requires Firefox 142 or newer. Firefox removes a temporary add-on when it closes.

## Use

1. Open [My orders](https://www.aliexpress.com/p/order/index.html) on AliExpress. A panel appears in the bottom right corner.
2. Choose the company the invoice is for (first fill it in under *Edit*, or take the name and address from your last order with *Take from last order*).
3. Enter the amount from your bank statement and, optionally, the payment date, then click *Find orders by amount*, or tick the orders yourself.
4. Click *Create invoice*, check it (names, quantities, prices and amounts can be changed right on the invoice) and use *Print / Save PDF*, or download it as CSV or ISDOC.

At the end of a month, open *Invoices for a month* in the panel, click *Load orders*, optionally paste the lines of your bank statement, check the payments and click *Save each as PDF*.

The version shown in the panel header tells you which version is loaded.

## Development

```
npm test                          # unit tests (totals, receipts, translations, settings, export)
npm run check                     # files and commits: no personal data or e-mail addresses
node tools/build-store.js         # store packages for Chrome and Edge, and for Firefox -> dist/*.zip
node tools/make-store-images.js   # store screenshots with demo data (needs Chrome); --site: pictures for the website
node tools/make-site.js           # website in docs/ (GitHub Pages)
npm run icons                     # icons
npm run locales                   # _locales (name and description for Chrome)
```

`npm run check` also runs before every `git push` once the hook is enabled with `git config core.hooksPath .githooks`.

- `src/core.js` - amounts, receipts, allocation, search by amount (runs in Node too)
- `src/page-bridge.js` - reads order receipts through the AliExpress page's own request library
- `src/orders.js`, `src/orders.css` - panel and checkboxes on "My orders"
- `src/invoice.*` - the invoice page
- `src/documents.js`, `src/export.js` - the invoices of the invoice page and their CSV and ISDOC export (run in Node too)
- `src/rates.js` - ECB exchange rates for the amounts in the currency of the company's country (runs in Node too)
- `src/options.*`, `src/settings.js` - settings, backup and restore
- `src/i18n.js` - translations; `test/i18n.test.js` checks that no language misses a text
- `store/` - store listing texts, privacy answers, screenshots and the publishing guide (Chrome Web Store, Firefox Add-ons)
- `docs/` - the website, made by `tools/make-site.js` and served by GitHub Pages from the `docs` folder of `main`

The extension depends on AliExpress's internal receipt API (`mtop.global.finance.taxation.invoice.queryOrderReceiptInfo`). If AliExpress changes it, the extension needs an update.

## Disclaimer

Not affiliated with AliExpress or Alibaba. The invoice is compiled by the user from their AliExpress order data; check your local accounting rules for how to use it.

## License

[MIT](LICENSE)
