# Publishing in the Chrome Web Store

Steps for the maintainer. The texts and answers are ready in this folder, copy them from here.

## 1. Package

```
npm test
node tools/build-store.js
```

This creates `dist/combined-invoice-for-aliexpress-<version>.zip`. Before packaging, the script checks that the
default settings contain no company and that no file contains a string from the denylist
(`../ali-faktura-denylist.txt` outside the repository, or the path in the `ALIFA_DENYLIST` variable).

## 2. Developer account (once)

1. Open https://chrome.google.com/webstore/devconsole and sign in with the Google account that will own the extension.
2. Pay the one-time registration fee (5 USD), confirm the contact e-mail and verify your identity if Google asks for it.
3. Declare whether you are a trader under EU rules. For a free extension that sells nothing this is usually "non-trader". The store shows the contact details of traders.

## 3. New item

In the Developer Dashboard click **Add new item** and upload the ZIP from step 1.

### Store listing

Copy from `store/listing.md`:

- the descriptions: English for the default language, plus Slovak, Czech, Hungarian, Polish, German and Romanian, each pasted under its language in "Current editing language",
- category **Productivity > Tools**,
- icon `store/icon-store-128.png`,
- screenshots `store/screenshots/*.png` (1280 x 800) in file name order,
- small promo tile `store/promo-440x280.png`,
- homepage URL https://dyonos.github.io/combined-invoice-for-aliexpress/ (the website) and support URL
  https://ingrep.featurebase.app (the feedback board).

The name and the short description come from the extension itself (`_locales`).

### Privacy practices

Copy the answers from `store/privacy-practices.md` (single purpose, permission justification, no remote code,
data categories and the three certifications). Privacy policy URL:
https://github.com/Dyonos/combined-invoice-for-aliexpress/blob/main/PRIVACY.md

### Distribution

- Visibility: **Public**
- Regions: all
- Price: free

## 4. Submit for review

Click **Submit for review**. The review usually takes a few days and the result comes by e-mail. After approval, add
the store link to the README (section Install).

## 5. New version

1. Raise the version in `manifest.json` and `package.json` and add the change to `CHANGELOG.md`.
2. Run `npm test` and `node tools/build-store.js`.
3. Push to GitHub. The pre-push hook first runs `npm run check` (personal data from the denylist) and stops the push if it finds any.
4. In the Dashboard open the item, **Package > Upload new package**, then **Submit for review** again.

When the look changes, regenerate the screenshots with `node tools/make-store-images.js`.

# Publishing in Firefox Add-ons

`node tools/build-store.js` also builds `dist/combined-invoice-for-aliexpress-<version>-firefox.zip`. It has the same
files, only its `manifest.json` differs: an event page instead of a service worker, the add-on ID, Firefox 142 or
newer and no data collection (`firefoxManifest()` in `tools/build-store.js`). The add-on ID must never change.

1. Sign in at https://addons.mozilla.org/developers/ with a Mozilla account and click **Submit a New Add-on**.
2. Distribution **On this site**, upload the Firefox ZIP, platform **Firefox** only (the panel is made for the
   AliExpress website on a computer).
3. Source code: **No**. The package is the source as it is, nothing is minified, bundled or generated.
4. Describe Add-on: the name and the summary come from `_locales`. The description is in `store/listing.md`, without
   the words about page numbers (Firefox prints none). Categories **Shopping** and **Download Management**, support
   website https://ingrep.featurebase.app (public feedback board, no account needed), homepage
   https://dyonos.github.io/combined-invoice-for-aliexpress/, license **MIT**. The extension sends no
   data, so a privacy policy is optional; the text of `PRIVACY.md` fits.
5. Notes for Reviewers: the extension works only on the "My orders" page of a signed-in AliExpress account and reads
   the order receipts through the page's own request library, so there is no test account to share.
6. After the submission add the icon `store/icon-store-128.png` and the screenshots `store/screenshots/*.png` under
   **Edit Product Page**.

New version: open the add-on in the Developer Hub, **Upload New Version** with the new Firefox ZIP.
