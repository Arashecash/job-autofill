/*
 * Service worker: toolbar / shortcut / context-menu entry points, and the
 * optional call to the Claude API for fields the rules could not map.
 */
importScripts('shared/fields.js', 'shared/storage.js');
const JA = globalThis.JA;

const CONTENT_FILES = [
  'src/shared/fields.js', 'src/shared/storage.js',
  'src/content/detect.js', 'src/content/match.js', 'src/content/fill.js', 'src/content/ui.js', 'src/content/tracker.js', 'src/content/main.js',
];

// ------------------------------------------------------------------ fill
async function fillTab(tabId) {
  const target = { tabId, allFrames: true };
  let results;
  try {
    results = await chrome.scripting.executeScript({ target, func: () => (globalThis.JA && globalThis.JA.run ? globalThis.JA.run() : 'missing') });
    if (results.some((r) => r.result === 'missing')) {
      // Tab was open before the extension was installed or reloaded.
      await chrome.scripting.executeScript({ target, files: CONTENT_FILES });
      results = await chrome.scripting.executeScript({ target, func: () => globalThis.JA.run() });
    }
  } catch (e) {
    return { error: `Can't fill this page: ${e.message}` };
  }
  const total = { controls: 0, filled: 0, ai: 0, review: 0, skipped: 0, failed: 0, aiError: null };
  for (const r of results) {
    const v = r.result;
    if (!v || typeof v !== 'object') continue;
    for (const k of Object.keys(total)) {
      if (k === 'aiError') total.aiError = total.aiError || v.aiError;
      else total[k] += v[k] || 0;
    }
  }
  const { settings } = await JA.storage.load();
  total.tracker = !!settings.trackerUrl;
  await showToast(tabId, total);
  return total;
}

function toastHtml(t) {
  if (t.error) return `<b>Job Autofill</b><br>${t.error}`;
  if (!t.controls) return '<b>Job Autofill</b><br>No form fields found on this page.';
  const c = JA_COLORS;
  const lines = [`<b>Filled ${t.filled + t.ai} field${t.filled + t.ai === 1 ? '' : 's'}</b>`];
  if (t.filled) lines.push(`<span class="k" style="background:${c.profile}"></span>${t.filled} from your profile`);
  if (t.ai) lines.push(`<span class="k" style="background:${c.ai}"></span>${t.ai} suggested by Claude, please review`);
  if (t.review) lines.push(`<span class="k" style="background:${c.review}"></span>${t.review} required field${t.review === 1 ? ' still needs' : 's still need'} you`);
  if (t.skipped) lines.push(`${t.skipped} already had a value (kept)`);
  if (t.aiError) lines.push(`<span style="color:#ffb4a8">AI: ${escapeHtml(t.aiError)}</span>`);
  if (t.tracker) lines.push('<a href="#" data-act="tracker" style="color:#7ee2b8">+ Add to job tracker</a>');
  return lines.join('<br>');
}
const JA_COLORS = { profile: '#22a06b', ai: '#8f5bd6', review: '#e2a400' };
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

async function showToast(tabId, total) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      func: (html) => globalThis.JA && globalThis.JA.ui && globalThis.JA.ui.toast(html),
      args: [toastHtml(total)],
    });
  } catch (e) { /* page without access, ignore */ }
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

// ------------------------------------------------------------ context menu
const MENU_FIELDS = ['fullName', 'firstName', 'lastName', 'email', 'phone', 'phoneNational', 'linkedin', 'github', 'portfolio', 'website',
  'addressLine1', 'city', 'postalCode', 'country', 'location', 'fullAddress', 'currentTitle', 'currentCompany', 'yearsExperience',
  'noticePeriod', 'salaryExpectation'];
const MENU_LABELS = { phoneNational: 'Phone (without country code)', fullAddress: 'Full address', phone: 'Phone (with country code)' };

async function buildMenus() {
  await chrome.contextMenus.removeAll();
  const { profile, snippets } = await JA.storage.load();
  const d = JA.derive(profile);
  chrome.contextMenus.create({ id: 'ja', title: 'Job Autofill', contexts: ['all'] });
  chrome.contextMenus.create({ id: 'ja-fill', parentId: 'ja', title: 'Fill this form', contexts: ['all'] });
  chrome.contextMenus.create({ id: 'ja-track', parentId: 'ja', title: 'Add this job to tracker…', contexts: ['all'] });
  chrome.contextMenus.create({ id: 'ja-sep', parentId: 'ja', type: 'separator', contexts: ['editable'] });
  for (const s of snippets) {
    if (!s.text) continue;
    const label = s.shortcut ? `${s.title}   ${s.shortcut}` : s.title;
    chrome.contextMenus.create({ id: 'ja-snip:' + s.id, parentId: 'ja', title: label, contexts: ['editable'] });
  }
  chrome.contextMenus.create({ id: 'ja-fields', parentId: 'ja', title: 'Insert profile value', contexts: ['editable'] });
  for (const k of MENU_FIELDS) {
    if (!d[k]) continue;
    const label = MENU_LABELS[k] || (JA.BY_KEY[k] && JA.BY_KEY[k].label.replace(/\s*\(.*\)$/, '')) || k;
    chrome.contextMenus.create({ id: 'ja-field:' + k, parentId: 'ja-fields', title: label, contexts: ['editable'] });
  }
  chrome.contextMenus.create({ id: 'ja-sep2', parentId: 'ja', type: 'separator', contexts: ['all'] });
  chrome.contextMenus.create({ id: 'ja-options', parentId: 'ja', title: 'Edit profile and settings…', contexts: ['all'] });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const id = String(info.menuItemId);
  if (id === 'ja-fill') return fillTab(tab.id);
  if (id === 'ja-options') return chrome.runtime.openOptionsPage();
  if (id === 'ja-track') {
    return chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [0] }, func: () => globalThis.JA && globalThis.JA.tracker && globalThis.JA.tracker.dialog({}) });
  }
  const { profile, snippets } = await JA.storage.load();
  let text = '';
  if (id.startsWith('ja-snip:')) {
    const s = snippets.find((x) => x.id === id.slice(8));
    text = s ? JA.render(s.text, profile) : '';
  } else if (id.startsWith('ja-field:')) {
    text = JA.derive(profile)[id.slice(9)] || '';
  }
  if (!text) return;
  const target = { tabId: tab.id, frameIds: [info.frameId || 0] };
  const run = () => chrome.scripting.executeScript({ target, func: (t) => globalThis.JA && globalThis.JA.insert ? globalThis.JA.insert(t) : 'missing', args: [text] });
  let [r] = await run();
  if (r && r.result === 'missing') {
    await chrome.scripting.executeScript({ target, files: CONTENT_FILES });
    await run();
  }
});

// -------------------------------------------------------------- triggers
chrome.commands.onCommand.addListener(async (cmd) => {
  if (cmd !== 'fill-form') return;
  const tab = await activeTab();
  if (tab) fillTab(tab.id);
});

chrome.runtime.onInstalled.addListener(async () => {
  const s = await chrome.storage.local.get(['profile', 'snippets', 'settings']);
  const init = {};
  if (!s.profile) init.profile = JA.DEFAULT_PROFILE;
  if (!s.snippets) init.snippets = JA.DEFAULT_SNIPPETS;
  if (!s.settings) init.settings = JA.DEFAULT_SETTINGS;
  if (Object.keys(init).length) await chrome.storage.local.set(init);
  await buildMenus();
  if (!s.profile) chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(buildMenus);
chrome.storage.onChanged.addListener((changes) => {
  if (changes.profile || changes.snippets) buildMenus();
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'fill') {
    (msg.tabId ? Promise.resolve({ id: msg.tabId }) : activeTab())
      .then((t) => fillTab(t.id)).then(sendResponse, (e) => sendResponse({ error: e.message }));
    return true;
  }
  if (msg.type === 'clear') {
    activeTab().then((t) => chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, func: () => globalThis.JA && globalThis.JA.ui && globalThis.JA.ui.clearAll() }))
      .then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }
  if (msg.type === 'ai-fill') {
    aiFill(msg).then(sendResponse, (e) => sendResponse({ error: e.message }));
    return true;
  }
  if (msg.type === 'tracker') {
    trackerCall(msg.action, msg.job, msg.settings).then(sendResponse, (e) => sendResponse({ error: e.message }));
    return true;
  }
  if (msg.type === 'tracker-prompt' || msg.type === 'tracker-open') {
    const tabId = sender.tab ? sender.tab.id : msg.tabId;
    chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      func: (auto) => globalThis.JA && globalThis.JA.tracker ? globalThis.JA.tracker.dialog({ auto }) : 'missing',
      args: [msg.type === 'tracker-prompt'],
    }).then(async ([r]) => {
      if (r && r.result === 'missing') {
        await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, files: CONTENT_FILES });
        await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, func: () => globalThis.JA.tracker.dialog({}) });
      }
      sendResponse({ ok: true });
    }, (e) => sendResponse({ error: e.message }));
    return true;
  }
  if (msg.type === 'ai-test') {
    testKey(msg).then(sendResponse, (e) => sendResponse({ error: e.message }));
    return true;
  }
  return false;
});

// --------------------------------------------------- Google Sheets tracker
async function trackerCall(action, job, override) {
  const settings = Object.assign({}, (await JA.storage.load()).settings, override || {});
  if (!settings.trackerUrl) throw new Error('Add your tracker web app URL in Job Autofill settings first.');
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(settings.trackerUrl)) throw new Error('The tracker URL should start with https://script.google.com/');
  const res = await fetch(settings.trackerUrl, {
    method: 'POST',
    headers: { 'content-type': 'text/plain;charset=utf-8' }, // plain text keeps Apps Script happy
    body: JSON.stringify({ action, job: job || {}, secret: settings.trackerSecret }),
    redirect: 'follow',
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch (e) {
    if (/accounts\.google\.com|Sign in/i.test(text)) throw new Error('The web app asks for a Google sign-in. Redeploy it with "Who has access: Anyone".');
    throw new Error(`Unexpected answer from the tracker (HTTP ${res.status}).`);
  }
  if (!json.ok) throw new Error(json.error || 'Tracker error');
  return json;
}

// -------------------------------------------------------------- Claude API
// Plain fetch to the Messages API: this extension has no build step, so it
// cannot bundle the Anthropic SDK.
const API_URL = 'https://api.anthropic.com/v1/messages';

function headersFor(apiKey, model) {
  const h = {
    'content-type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': '2026-10-21',
    'anthropic-dangerous-direct-browser-access': 'true',
  };
  if (/^claude-(opus|sonnet)-5-5/.test(model)) h['anthropic-beta'] = 'server-side-fallback-2026-07-01';
  return h;
}

async function callClaude(settings, body) {
  const model = settings.model || 'claude-opus-5-5';
  const req = Object.assign({ model }, body);
  if (/^claude-(opus|sonnet)-5-5/.test(model)) req.fallbacks = 'default';
  const res = await fetch(API_URL, { method: 'POST', headers: headersFor(settings.apiKey, model), body: JSON.stringify(req) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (json.error && json.error.message) || res.statusText;
    throw new Error(`${res.status} ${msg}`);
  }
  if (json.stop_reason === 'refusal') throw new Error('Claude declined this request');
  return json;
}

const ANSWER_SCHEMA = {
  type: 'object',
  properties: {
    answers: {
      type: 'array',
      items: {
        type: 'object',
        properties: { index: { type: 'integer' }, value: { type: 'string' } },
        required: ['index', 'value'],
        additionalProperties: false,
      },
    },
  },
  required: ['answers'],
  additionalProperties: false,
};

const SYSTEM = `You help a job candidate fill in a job application form. You get the candidate's profile, their saved answers, the page, and the form fields that simple rules could not fill.

Return an answer only when the profile or saved answers support it. Leave a field out when answering would mean inventing a fact (dates, salaries, IDs, references, legal or eligibility statements you can't confirm from the profile).
- For select, radio, buttons, combobox and listbutton fields that list options, the value must be copied exactly from the options.
- Numbers: digits only. Dates: YYYY-MM-DD when format is date.
- For open questions (textarea, or a text field asking for an explanation), write in the first person as the candidate: specific, plain, 50 to 150 words unless maxLength is smaller, using real details from the profile and the job page. No greetings, no placeholders, no claims the profile doesn't support.
- Never answer fields that ask for consent, signatures, or attestations.`;

async function aiFill(msg) {
  const { profile, snippets, settings } = await JA.storage.load();
  if (!settings.useAI || !settings.apiKey) return { answers: [] };
  const fields = settings.draftFreeText ? msg.fields : msg.fields.filter((f) => f.type !== 'textarea');
  if (!fields.length) return { answers: [] };
  const d = JA.derive(profile);
  const cleanProfile = Object.fromEntries(Object.entries(d).filter(([, v]) => v));
  const saved = snippets.filter((s) => s.text).map((s) => ({ title: s.title, text: JA.render(s.text, profile) }));
  const user = [
    `<profile>\n${JSON.stringify(cleanProfile, null, 1)}\n</profile>`,
    `<saved_answers>\n${JSON.stringify(saved, null, 1)}\n</saved_answers>`,
    `<page>\nTitle: ${msg.page.title}\nURL: ${msg.page.url}\nHeading: ${msg.page.heading}\n${msg.page.text ? 'Text: ' + msg.page.text : ''}\n</page>`,
    `<fields>\n${JSON.stringify(fields, null, 1)}\n</fields>`,
    'Answer the fields you can.',
  ].join('\n\n');
  const json = await callClaude(settings, {
    max_tokens: 16000,
    system: SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: ANSWER_SCHEMA } },
    messages: [{ role: 'user', content: user }],
  });
  const text = (json.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  let parsed;
  try { parsed = JSON.parse(text); } catch (e) { throw new Error('Could not read the AI answer'); }
  const valid = new Set(fields.map((f) => f.index));
  return { answers: (parsed.answers || []).filter((a) => valid.has(a.index)) };
}

async function testKey(msg) {
  const settings = Object.assign({}, JA.DEFAULT_SETTINGS, msg.settings);
  const json = await callClaude(settings, { max_tokens: 50, output_config: { effort: 'low' }, messages: [{ role: 'user', content: 'Reply with the word OK.' }] });
  return { ok: true, model: json.model };
}
