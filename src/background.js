/* Combined Invoice for AliExpress - service worker: opens the invoice page and the order list, and sets the page
   shown after the extension is removed. */

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'alifa-open-invoice') {
    const opts = { url: chrome.runtime.getURL('src/invoice.html' + (msg.draft ? '?draft=' + encodeURIComponent(msg.draft) : '')) };
    if (msg.active === false) opts.active = false;
    if (sender.tab) {
      opts.index = sender.tab.index + 1;
      opts.openerTabId = sender.tab.id;
    }
    chrome.tabs.create(opts).then(() => sendResponse({ ok: true }), (e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  if (msg && msg.type === 'alifa-open-options') {
    chrome.runtime.openOptionsPage().then(() => sendResponse({ ok: true }), (e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
  return false;
});

// After the extension is removed, the browser opens the public feedback board once, so anyone can say what was
// missing. The address has no parameters: nothing about the user or the invoices goes there.
const UNINSTALL_URL = 'https://ingrep.featurebase.app';

function setUninstallUrl() {
  try {
    const done = chrome.runtime.setUninstallURL(UNINSTALL_URL);
    if (done && typeof done.catch === 'function') done.catch(() => {});
  } catch (e) { /* not supported */ }
}

// After installation open the settings, so the company is filled in first.
chrome.runtime.onInstalled.addListener((details) => {
  setUninstallUrl();
  if (details.reason === 'install') chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(setUninstallUrl);

// Clicking the extension icon opens My orders on AliExpress.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: 'https://www.aliexpress.com/p/order/index.html' });
});
