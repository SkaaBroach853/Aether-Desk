chrome.runtime.onInstalled.addListener(() =>
  chrome.contextMenus.create({
    id: 'aether-capture',
    title: 'Capture with Aether Desk',
    contexts: ['selection', 'link', 'page'],
    documentUrlPatterns: ['http://*/*', 'https://*/*'],
  }),
);
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'aether-capture' || !tab || !/^https?:/.test(tab.url || '')) return;
  const settings = await chrome.storage.local.get(['pairingKey', 'disabledHosts']);
  if (!settings.pairingKey || (settings.disabledHosts || []).includes(new URL(tab.url).hostname)) {
    await chrome.action.openPopup();
    return;
  }
  const payload = {
    text: info.selectionText || info.linkUrl || tab.url,
    url: tab.url,
    title: tab.title || 'From Chrome',
    timestamp: Date.now(),
    nonce: crypto.randomUUID(),
  };
  if (payload.text.length > 45000) return;
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const data = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await chrome.tabs.update(tab.id, {
    url:
      'aetherdesk://capture?token=' +
      encodeURIComponent(settings.pairingKey) +
      '&data=' +
      encodeURIComponent(data),
  });
});
