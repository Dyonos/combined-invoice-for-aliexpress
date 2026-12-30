# Privacy policy - Combined Invoice for AliExpress

Last updated: 30 December 2026

Combined Invoice for AliExpress ("the extension") is a browser extension that combines AliExpress orders paid with one bank payment into one invoice. This policy explains which data it uses and where the data stays.

## Data the extension processes

- **Order data from your AliExpress account.** When you search by amount or create an invoice, the extension reads the order receipts of the orders on your AliExpress "My orders" page (order numbers, dates, items, quantities, prices, shipping, discounts, fees, taxes, the paid amount and the masked card number shown by AliExpress). It reads them through the AliExpress website you are signed in to, using your own session. Delivery addresses from the receipts are discarded and never stored, except when you click *Take from last order* on My orders: then the name and the delivery address of your last order are read once and saved only as a company in the extension's settings in your browser, where you can change or remove them. The phone number is never taken.
- **Data you enter.** Your company details (name, address, company ID, tax ID, VAT ID, logo), invoice texts and settings, the bank amount and payment date you type in, and the lines of a bank statement you paste to check the invoices of a month.

## Where the data is stored

All data stays in your browser:

- settings, recently created invoices and the number of printed invoices (for a one-time request to rate the extension) in the extension's local storage in the browser,
- a list of the invoices and credit notes already made (their order numbers, document numbers and the day they were made), so the invoices of a month show which payments already have one. It is in the extension's local storage too, and entries older than about 18 months are deleted,
- the next numbers of your own document number series, if you use one, and the exchange rates downloaded from the European Central Bank (currency, day and rate), in the extension's local storage too,
- the current order selection, and the orders of a loaded month, quarter or year with the pasted statement lines, in the session storage of the AliExpress tab, until the tab is closed.

Product images, if you switch them on for the invoice, are loaded from the AliExpress image servers, the same way the AliExpress website loads them.

When a document is for a company whose country has another currency than the document (for example an invoice in euros for a Czech company), the extension downloads the euro reference exchange rates of the European Central Bank (ECB) for the days it needs from the ECB Data Portal (https://data-api.ecb.europa.eu). The request contains only currency codes and dates, nothing about you, your orders or your company; like any web request, it reaches the ECB from your IP address. You can switch this off in the settings ("Also show the amounts in the currency of the company's country").

The "Problem or idea?" link and the "Report a problem" link next to errors open a public feedback board at https://ingrep.featurebase.app, run by Featurebase. The extension sends nothing there by itself. What you write or vote for there is handled by Featurebase, and what you post is public. When you remove the extension, the browser opens the same board once, so you can tell what was missing; the address of the page contains no data about you.

## What the extension does not do

- It does not send your data to the developer or to any third party. It has no server of its own.
- It does not use analytics, tracking, advertising or affiliate links.
- It does not sell or share data and does not use it for any purpose other than creating the invoice.

## Permissions

- `storage`: saves your settings, recent invoices, the list of documents already made, the next numbers of your own number series and the downloaded exchange rates locally in the browser.
- Access to the AliExpress "My orders" page and order detail page (`aliexpress.com/p/order/index.html`, `aliexpress.com/p/order/detail.html`): adds the selection panel and an invoice button and reads your order receipts.

## Deleting your data

Removing the extension from the browser deletes all data it stored. On the extension's settings page you can also restore the default settings at any time.

## Contact

Questions, problems or ideas: https://ingrep.featurebase.app (no account needed), or an issue at https://github.com/Dyonos/combined-invoice-for-aliexpress/issues
