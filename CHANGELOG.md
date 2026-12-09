# Changelog

The version is in `manifest.json` and is shown in the panel header, on the invoice page and in the settings.

## 1.26.3 - 2026-12-09

- Invoices for a quarter or a year: the period list in "Invoices for a month" has the quarters and the years too (the previous month stays preselected). Joining orders into payments, the check against the bank statement, the marks of documents made before and "Save each as PDF" work the same as for a month. The ZIP with the CSV and ISDOC files is named by the period, for example "2026-Q4".
- A long period takes a while, because every receipt is loaded: the panel shows how far it got, with a bar and, while receipts load, about how many minutes are left. "Stop" ends the loading; what is already loaded stays in the tab, so loading again goes on from there. Stopped while it adds orders that AliExpress skipped in the list, it shows the payments and says from which day such orders may be missing.

## 1.26.2 - 2026-12-09

- An empty customer is hard to miss: when the company in "Invoice to" has no name, the invoice page says so above the fields, with a button to the company settings, and the customer block shows "Fill in your company" on the screen (it is not printed). "Save each as PDF" asks before the first print window: fill in the company, or save anyway. Once the company is filled in, it offers to continue.
- "Take from last order": while no company is filled in, the panel on My orders can fill one in with the name and the delivery address of your last order. The address is read only on this click and the phone number never; the company is saved only in the settings in your browser. The settings then open with it, to check the address (it can be a pickup point or a parcel locker) and to add the company ID, tax ID and VAT ID.

## 1.26.1 - 2026-12-07

- The settings backup also keeps the next numbers of your own number series and the list of documents made. Imported in another browser or after reinstalling the extension, the numbers go on where they were: a number never goes back, and a document the browser already knows keeps its record.

## 1.26.0 - 2026-12-07

- Document title: "Invoice" stays the default. The settings can switch to neutral titles, "Purchase summary" and "Refund summary" in the invoice language, or to a title of your own.
- Corrected titles: a German credit note is a "Rechnungskorrektur" ("Gutschrift" means self-billing) and a Hungarian one a "Módosító számla". Turkish, Russian, Ukrainian and Japanese documents have neutral titles, because there the old ones meant a request for payment or a document only a seller issues.
- VAT collected by AliExpress is shown under the total as "of which VAT 23% (collected by AliExpress)", and the date of payment is named the tax point.
- A credit note names its invoice ("to invoice No. ... of ...") and shows the VAT paid back when the refunded orders have one VAT rate.
- Customs duty and the handling fee in "Shipping and fees" are lines of their own. An order over 150 euros without VAT on the receipt gets a note that import VAT can be deducted only on the basis of a customs declaration in the buyer's name.
- Optional on the invoice page: a column with the unit price without VAT (when the document has one VAT rate), and signatures with the posting (prepared by, approved / posted by, debit / credit), with the names from the settings.
- Own number series, for example 2026/0001, with the format and the next number in the settings. A number is used up when its document is printed, saved as PDF or exported, and a document made again keeps its number.
- The amounts also in the currency of the company's country, for example in CZK on an invoice in euros for a Czech company, at the last euro reference rate of the European Central Bank before the day of payment. The extension downloads the rates it needs from the ECB Data Portal; the request contains only currencies and dates. It can be switched off in the settings.
- The default supplier follows the company's country: AliExpress CIS Holding for Russia and the other CIS countries, AliExpress Korea Holding for South Korea.
- French company details are labelled SIREN and N° TVA intracommunautaire, Korean ones 사업자등록번호.

## 1.25.0 - 2026-12-07

- Invoices for a month: a new section in the panel on My orders. Choose a month (the previous one is preselected) and click "Load orders". The extension loads all orders of the month with their receipts, fills in orders that AliExpress skipped in the list, and puts the orders of one checkout (paid on the same day, with order numbers that follow each other) on one invoice, so there is one invoice per bank payment. Refunded orders get credit notes.
- Optional check against the bank statement: paste the lines of your statement and every payment shows whether its amount is there to the cent, on the day of the payment or up to 3 days later. A payment that is not on the statement may have been paid in another currency. A credit note gets the day the refund appears on the statement.
- Before the invoices are made, a payment can be left out (a private purchase, for example), split into one invoice per order or joined with the payment above, and "Show orders" ticks its orders on the page. The total of the month and the number of invoices and credit notes are shown at the bottom.
- "Save each as PDF": the invoices and credit notes of the month open on one page and the print window opens for each of them in turn, so every document is saved as a PDF of its own. A bar at the bottom shows the progress and can stop and continue it. The month can also be saved all in one PDF, or downloaded as one ZIP with the CSV of all documents and an ISDOC file of each. The invoice page has the same button whenever it shows several documents.
- Documents made before: the extension remembers which invoices and credit notes were printed, saved or exported (in the browser, for about 18 months). In the month list such a payment shows "invoice already made" with the date and number and is not ticked; "Make again" ticks it again.
- PDF names by date: the print window offers a name like "2026-11-03 AliExpress 66.63 EUR AE-20261103-6663", so the PDFs sort by date. ISDOC files are named the same way.
- The section replaces "Or all orders of a period": one invoice per day or per order and a custom period from - to are options of the new section.
- Invoice page: a page with several invoices can show invoices and credit notes together, each credit note right after its invoice. When only some of the invoices have a bank amount, the check says how many of them match it. A refund is no longer repeated as a warning when its credit note is on the page.
- Removing the extension opens the feedback board once, to tell what was missing.

## 1.24.0 - 2026-12-02

- New name in the browser and in the stores, with the words people search for: "Combined Invoice Generator for AliExpress". In German, Hungarian and Dutch the name now has the plain words for an AliExpress invoice ("Rechnung", "számla", "factuur"), because the store search finds whole words only. The panel, the invoice page and the ISDOC export keep the name Combined Invoice.
- Website with a guide in English, Slovak, Czech, German and Polish: https://dyonos.github.io/combined-invoice-for-aliexpress/

## 1.23.0 - 2026-12-01

- "Problem or idea?" and "Report a problem" next to errors open a public feedback board (https://ingrep.featurebase.app) instead of GitHub. Anyone can post ideas and problems and vote for them there without an account, and the board shows which ideas are planned, in progress or done.

## 1.22.0 - 2026-11-29

- Firefox: the extension runs in Firefox 142 or newer. `node tools/build-store.js` builds a package for Firefox Add-ons next to the package for the Chrome Web Store and Microsoft Edge Add-ons, both from the same source.
- Firefox: the printed invoice and its PDF have no Firefox header and footer (title, address of the page, date). Firefox cannot print anything in the page margins, so its PDF has no page numbers.
- Firefox: the hint on the invoice page names Firefox's "Save to PDF", and an installation from Firefox Add-ons asks once for a rating there.
- Nothing changes in Chrome and Edge.

## 1.21.1 - 2026-11-29

- The one-time request for a rating after the third printed invoice points to the store the extension was installed from: the Chrome Web Store or Microsoft Edge Add-ons. Installations from anywhere else do not ask.
- The privacy policy names no particular browser.

## 1.21.0 - 2026-11-29

- "Problem or idea?" link at the bottom of the panel on AliExpress and of the settings page, to the issues of the project on GitHub. Until now such a link was shown only next to technical errors.

## 1.20.0 - 2026-11-29

- More currencies: amounts in the currency of the AliExpress account are recognised by their sign (for example ₪, ₺, ₽, ₴, ₹, ₩, ¥, C$, A$, R$) or by their ISO code next to the amount (for example ILS 12.30). Until now, many of these currencies showed as euros, and Canadian, Australian and other dollars as US dollars.
- When a receipt shows only "$" or "¥", the currency of the payment on the receipt decides.

## 1.19.0 - 2026-11-25

- New short description in Chrome and the Chrome Web Store, in all 17 languages. It starts with the words people search for, such as "AliExpress invoice".
- After the third printed invoice, an installation from the Chrome Web Store asks once for a rating there. "Rate it" or "No, thanks" ends the request for good. Only the number of printed invoices is kept in the browser, and nothing is sent anywhere.

## 1.18.0 - 2026-11-25

- Changes right on the invoice: click a quantity, a unit price or the amount of a shipping, discount or fee line and type a new value. The line, the order total, the VAT (at the rate of the order) and the check against the bank amount are calculated again; the invoice number stays.
- Lines added by hand: "+ Item" and "+ Fee" under every order (a discount is a fee with a minus sign). They can be named and removed again, and shipping and fee lines can be renamed like item names.
- Changes stay with the invoice tab, also after a reload, and are in the CSV and ISDOC export. "Undo changes" puts everything back as on the receipts.
- The panel of the invoice page can be on the side (the default in wide windows), at the top or hidden. When it is hidden or scrolled away, a small bar with printing stays.

## 1.17.0 - 2026-11-23

- Several invoices in one PDF: under "Several payments at once", also for all orders of a period, "All invoices in one PDF" opens all prepared invoices on one page. Each invoice starts on a new printed page and keeps its own number and dates, the toolbar options apply to all of them, and the invoice numbers can be edited right on the invoices.
- Export for accounting on the invoice page: CSV with the lines and totals of the shown invoices, and ISDOC 6.0.2 electronic invoices (the Czech and Slovak standard), several invoices in one ZIP file. A credit note is exported as an ISDOC credit note.
- Invoices on one page with the same date and amount get different numbers.
- Older invoice drafts are also removed when they take up too much of the browser storage.

## 1.16.0 - 2026-11-23

- Credit notes for refunded orders: the invoice page switches to "Credit note" when an order has a refund.
- Invoice button next to every order and on the order detail page, for the invoice of one order.
- Invoices for all orders of a period, one per day or per order.
- Optional company logo, product images, stores, order status and order dates on the invoice; editable date of issue.
- The note "Compiled by the customer from AliExpress order receipts." is no longer printed (a footer note can still be set in the settings).

## 1.15.0 - 2026-11-01

- Several payments at once: paste amounts and dates from the bank statement (one payment per line), the extension finds the orders of each payment and opens one invoice per payment.
- Each invoice tab keeps its own data, so several invoices can be open at the same time.
- Store link in the README.

## 1.14.0 - 2026-11-01

- Amounts in the panel and on the invoice page use the currency of the orders (for example PLN, CZK, HUF or RON), not always euros. Amounts in lei are recognised.
- Interface and invoice in 17 languages: Romanian, Italian, Dutch, Turkish, Ukrainian, Japanese and Korean added.
- The invoice language is set separately from the interface, in the settings and on the invoice page. Default texts (title, notes) follow the invoice language.
- After installation the settings page opens with a short guide, and the panel points to Edit until a company is filled in.
- "Report a problem" link next to technical errors.
- `npm run check` checks the repository for personal data and runs before every `git push` (hook in `.githooks`).
- Store descriptions in all 17 languages.
- Page titles of the settings and the invoice page fixed.

## 1.13.0 - 2026-10-24

- Public release preparation: new name "Combined Invoice for AliExpress" (localized in 10 languages), no personal data in the defaults, empty customer company to fill in.
- Settings backup: export and import of settings (companies, texts, language) as a JSON file.
- Optional note at the bottom of the invoice (default: "Compiled by the customer from AliExpress order receipts.").
- Chrome Web Store package script with a personal-data check, store listing texts, privacy policy and screenshots.

## 1.12.0 - 2026-10-24

- Interface in 10 languages (English by default, Slovak, Czech, Hungarian, Polish, German, Spanish, French, Portuguese, Russian), switchable in the panel, on the invoice page and in the settings. The invoice itself stays in English.

## 1.11.0

- "Shipping without tracking" adds "(no tracking)" to the "Shipping and fees" line.

## 1.10.0

- With a payment date, search by amount fills in orders that AliExpress skipped in the order list (orders of one checkout have consecutive numbers).
- "Shipping without tracking" option; both invoice options remember their last state.

## 1.9.0

- Add an order by its number (e.g. from the confirmation e-mail) even if the order list does not show it.

## 1.8.0

- Optional payment date for search by amount; also tries 1 to 3 days earlier.

## 1.7.0

- "Shipped from an EU warehouse" option can be on by default.

## 1.6.0

- "EU Stock" is added to the item variant line.

## 1.5.0

- Search by amount loads older orders by itself and only combines orders from one day.

## 1.4.0

- PDF without browser header and footer, page numbers only.

## 1.3.0

- "Shipping and fees" label, EU warehouse note per order.

## 1.2.0

- Removed VAT breakdowns from the invoice lines.

## 1.1.0

- Version shown in the panel, company selection in the panel, invoice in English with the AliExpress operator as supplier, payment and issue date = order date.

## 1.0.0

- First version: checkboxes on "My orders", bank amount, search by amount, invoice from the official order receipts with totals that match to the cent.
