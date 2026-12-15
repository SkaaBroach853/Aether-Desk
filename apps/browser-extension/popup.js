let tab, host, stored;
const $ = (id) => document.getElementById(id);
const status = (text) => {
  $('status').textContent = text;
};
const valid = () => tab && /^https?:\/\//.test(tab.url || '');
async function init() {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  stored = await chrome.storage.local.get(['pairingKey', 'disabledHosts', 'captures']);
  $('key').value = stored.pairingKey || '';
  if (!valid()) {
    status('Capture is available on normal HTTP and HTTPS pages.');
    $('capture').disabled = $('link').disabled = $('annotate').disabled = true;
    return;
  }
  host = new URL(tab.url).hostname;
  $('enabled').checked = !(stored.disabledHosts || []).includes(host);
  try {
    const result = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.getSelection()?.toString() || '',
    });
    $('text').value = result[0]?.result || '';
  } catch {
    status('This page does not permit selection capture. You can save its link.');
  }
  render();
}
function render() {
  const target = $('entries');
  target.replaceChildren();
  for (const entry of (stored.captures || [])
    .filter((c) => c.host === host)
    .slice(-12)
    .reverse()) {
    const p = document.createElement('p');
    p.textContent = entry.text.slice(0, 180);
    target.append(p);
  }
}
async function send(text) {
  if (!valid() || !$('enabled').checked) throw new Error('Enable this website to capture.');
  const token = $('key').value.trim();
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error('Pair the desktop app first.');
  const payload = {
    text,
    url: tab.url,
    title: tab.title || host,
    timestamp: Date.now(),
    nonce: crypto.randomUUID(),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const data = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const deepLink =
    'aetherdesk://capture?token=' + encodeURIComponent(token) + '&data=' + encodeURIComponent(data);
  await chrome.tabs.update(tab.id, { url: deepLink });
  stored.captures = [
    ...(stored.captures || []),
    { host, text, url: tab.url, createdAt: Date.now() },
  ].slice(-200);
  await chrome.storage.local.set({ captures: stored.captures });
  render();
  status('Sent to desktop. Allow Chrome to open Aether Desk if asked.');
}
const guarded = (fn) => async () => {
  try {
    await fn();
  } catch (error) {
    status(error.message || 'Capture failed.');
  }
};
$('pair').onclick = guarded(async () => {
  const key = $('key').value.trim();
  if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Paste the 64-character pairing key.');
  await chrome.storage.local.set({ pairingKey: key });
  status('Paired. Keep your key private.');
});
$('enabled').onchange = guarded(async () => {
  const hosts = new Set(stored.disabledHosts || []);
  $('enabled').checked ? hosts.delete(host) : hosts.add(host);
  stored.disabledHosts = [...hosts];
  await chrome.storage.local.set({ disabledHosts: [...hosts] });
});
$('capture').onclick = guarded(async () => {
  const text = $('text').value.trim();
  if (!text) throw new Error('Select some text or write a note.');
  if (text.length > 45000) throw new Error('Keep captures below 45,000 characters.');
  await send(text);
});
$('link').onclick = guarded(() => send(tab.url));
$('annotate').onclick = guarded(async () => {
  if (!$('enabled').checked) throw new Error('Enable this website first.');
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed) throw new Error('Select text on the page first.');
      const range = selection.getRangeAt(0);
      const mark = document.createElement('mark');
      mark.style.backgroundColor = '#f2e69e';
      try {
        range.surroundContents(mark);
      } catch {
        throw new Error('Select text within one paragraph.');
      }
      selection.removeAllRanges();
    },
  });
  status('Highlighted on this page until it reloads.');
});
$('clear').onclick = guarded(async () => {
  stored.captures = (stored.captures || []).filter((c) => c.host !== host);
  await chrome.storage.local.set({ captures: stored.captures });
  render();
  status('Website history cleared from this extension.');
});
init().catch((error) => status(error.message));
