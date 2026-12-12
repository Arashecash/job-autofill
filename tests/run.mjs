// End-to-end test: loads the unpacked extension in Chrome for Testing, fills
// each fixture form through the real background worker, and checks every
// element marked with data-expect / data-expect-text / data-expect-checked.
//
//   npm i puppeteer-core
//   CHROME=/path/to/chrome-for-testing node tests/run.mjs
//
// Branded Google Chrome ignores --load-extension since v137, so use Chrome
// for Testing or Chromium.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const extPath = path.resolve(here, '..');
const fixtures = path.join(here, 'fixtures');

const PROFILE = {
  firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com', phoneCountryCode: '+90', phoneNumber: '5321234567',
  street: 'Bagdat Caddesi', houseNumber: '123', addressLine2: 'Daire 4', district: 'Kadikoy', city: 'Istanbul', postalCode: '34710', state: 'Izmir',
  country: 'Turkey', linkedin: 'https://linkedin.com/in/janedoe', github: 'https://github.com/janedoe', portfolio: 'https://janedoe.dev',
  website: 'https://blog.janedoe.dev', currentTitle: 'Lead Mobile Engineer', currentCompany: 'Acme Corp', yearsExperience: '12', yearsFlutter: '6',
  noticePeriod: '2 weeks', salaryExpectation: 'EUR 70,000', workAuthorization: 'yes', requiresSponsorship: 'yes', willingToRelocate: 'yes',
  remoteOk: 'yes', over18: 'yes', gender: 'Male', dateOfBirth: '1988-05-01', degree: "Bachelor's degree", englishLevel: 'C1 / Professional',
  howDidYouHear: 'LinkedIn', phoneType: 'Mobile', coverLetter: 'Dear team, I am a mobile engineer.',
  veteranStatus: 'Decline to answer', disabilityStatus: 'Decline to answer', ethnicity: 'Decline to answer',
};
const SNIPPETS = [
  { id: 's-li', title: 'LinkedIn URL', shortcut: '/l', text: '{{linkedin}}', keywords: '' },
  { id: 's-why', title: 'Why', shortcut: '', keywords: 'why do you want', text: 'I like your mission.' },
];

const VENDOR = {
  '/vendor/react.js': path.join(extPath, 'node_modules/react/umd/react.production.min.js'),
  '/vendor/react-dom.js': path.join(extPath, 'node_modules/react-dom/umd/react-dom.production.min.js'),
  '/vendor/dayjs.js': path.join(extPath, 'node_modules/dayjs/dayjs.min.js'),
  '/vendor/antd.js': path.join(extPath, 'node_modules/antd/dist/antd.min.js'),
};
const hasReact = fs.existsSync(VENDOR['/vendor/react.js']);
const hasAntd = hasReact && fs.existsSync(VENDOR['/vendor/antd.js']);
const server = http.createServer((req, res) => {
  if (VENDOR[req.url]) { res.writeHead(200, { 'content-type': 'text/javascript' }); return fs.createReadStream(VENDOR[req.url]).pipe(res); }
  const file = path.join(fixtures, path.normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(fixtures) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': file.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  headless: true,
  pipe: true,
  enableExtensions: [extPath],
  args: ['--no-sandbox'],
});

const swTarget = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('src/background.js'));
const sw = await swTarget.worker();
await new Promise((r) => setTimeout(r, 1500)); // let onInstalled write its defaults first
await sw.evaluate(async (profile, snippets) => {
  await chrome.storage.local.set({ profile: Object.assign({}, JA.DEFAULT_PROFILE, profile), snippets, settings: JA.DEFAULT_SETTINGS });
}, PROFILE, SNIPPETS);

let failures = 0;
let checks = 0;
const only = process.argv[2];
for (const name of fs.readdirSync(fixtures).filter((f) => f.endsWith('.html') && (!only || f.includes(only)))) {
  if (name === 'react.html' && !hasReact) { console.log('- react.html skipped (npm i react@18 react-dom@18 to run it)'); continue; }
  if (name === 'antd.html' && !hasAntd) { console.log('- antd.html skipped (npm i to install antd and dayjs)'); continue; }
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + name, { waitUntil: 'load' });
  await page.bringToFront();
  await new Promise((r) => setTimeout(r, 300));
  const summary = await sw.evaluate(async (url) => {
    const [tab] = await chrome.tabs.query({ url });
    return fillTab(tab.id);
  }, base + name);

  const results = await page.evaluate(() => {
    const out = [];
    const label = (el) => el.id || el.name || el.getAttribute('data-automation-id') || el.outerHTML.slice(0, 60);
    for (const el of document.querySelectorAll('[data-expect]')) {
      out.push({ what: label(el), want: el.dataset.expect, got: el.dataset.chosen !== undefined ? el.dataset.chosen : el.value });
    }
    for (const el of document.querySelectorAll('[data-expect-text]')) {
      const got = el.tagName === 'SELECT' ? (el.options[el.selectedIndex] || {}).text : (el.dataset.chosen || el.textContent.trim());
      out.push({ what: label(el), want: el.dataset.expectText, got });
    }
    for (const el of document.querySelectorAll('[data-expect-checked]')) out.push({ what: label(el), want: 'checked', got: el.checked ? 'checked' : 'unchecked' });
    for (const el of document.querySelectorAll('[data-expect-unchecked]')) out.push({ what: label(el), want: 'unchecked', got: el.checked ? 'checked' : 'unchecked' });
    for (const el of document.querySelectorAll('[data-yesno]')) out.push({ what: 'yes/no buttons', want: 'Yes', got: el.dataset.chosen || '' });
    return out;
  });

  // Text Blaze style shortcut: type " /l" into an unlabeled field.
  if (await page.$('#sc')) {
    await page.click('#sc');
    await page.keyboard.type('see /l');
    await new Promise((r) => setTimeout(r, 300));
    results.push({ what: 'shortcut /l', want: 'see https://linkedin.com/in/janedoe', got: await page.$eval('#sc', (e) => e.value) });
  }

  const bad = results.filter((r) => r.want !== r.got);
  checks += results.length;
  failures += bad.length + errors.length;
  console.log(`${bad.length || errors.length ? '✗' : '✓'} ${name}: ${results.length - bad.length}/${results.length} ok  ` +
    `(filled ${summary.filled}, review ${summary.review}, skipped ${summary.skipped})`);
  for (const b of bad) console.log(`    ${b.what}: want ${JSON.stringify(b.want)} got ${JSON.stringify(b.got)}`);
  for (const e of errors) console.log(`    page error: ${e}`);
  await page.close();
}

// AI fallback with a stubbed Messages API: the Kotlin question is unknown to the rules.
{
  await sw.evaluate(async () => {
    const s = (await chrome.storage.local.get('settings')).settings;
    await chrome.storage.local.set({ settings: Object.assign({}, s, { useAI: true, apiKey: 'test-key' }) });
    globalThis.__lastRequest = null;
    globalThis.fetch = async (url, init) => {
      globalThis.__lastRequest = { url, headers: init.headers, body: JSON.parse(init.body) };
      const fields = JSON.parse(globalThis.__lastRequest.body.messages[0].content.match(/<fields>\n([\s\S]*?)\n<\/fields>/)[1]);
      const kotlin = fields.find((f) => /kotlin/i.test(f.question));
      return new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ answers: kotlin ? [{ index: kotlin.index, value: '4' }] : [] }) }] }), { status: 200 });
    };
  });
  const page = await browser.newPage();
  await page.goto(base + 'linkedin.html', { waitUntil: 'load' });
  const summary = await sw.evaluate(async (url) => { const [tab] = await chrome.tabs.query({ url }); return fillTab(tab.id); }, base + 'linkedin.html');
  const got = await page.$eval('#l6b', (e) => e.value);
  const req = await sw.evaluate(() => globalThis.__lastRequest);
  const okReq = req && req.body.model === 'claude-opus-5-5' && req.body.output_config.format.type === 'json_schema' && req.headers['x-api-key'] === 'test-key';
  const ok = got === '4' && summary.ai === 1 && okReq;
  checks += 1;
  if (!ok) failures++;
  console.log(`${ok ? '✓' : '✗'} AI fallback (stubbed API): kotlin=${JSON.stringify(got)} ai=${summary.ai} request ok=${okReq}`);
  await page.close();
}

// Job tracker: page → dialog → stubbed Apps Script endpoint.
{
  await sw.evaluate(async () => {
    const s = (await chrome.storage.local.get('settings')).settings;
    await chrome.storage.local.set({ settings: Object.assign({}, s, { useAI: false, trackerUrl: 'https://script.google.com/macros/s/test/exec', trackerSecret: 'k', trackerAskOnSubmit: true }) });
    globalThis.__trackerCalls = [];
    globalThis.fetch = async (url, init) => {
      const body = JSON.parse(init.body);
      globalThis.__trackerCalls.push({ url, body });
      const ans = body.action === 'lookup' ? { ok: true, found: false } : { ok: true, added: true, row: 7 };
      return new Response(JSON.stringify(ans), { status: 200 });
    };
  });
  const openDialog = (url) => sw.evaluate(async (u) => {
    const [tab] = await chrome.tabs.query({ url: u });
    await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [0] }, func: () => globalThis.JA.tracker.dialog({}) });
  }, url);
  const readDialog = (page) => page.evaluate(() => {
    const host = Array.from(document.querySelectorAll('[data-job-autofill-ui]')).find((h) => h.shadowRoot && h.shadowRoot.getElementById('company'));
    if (!host) return null;
    const v = (id) => host.shadowRoot.getElementById(id).value;
    return { company: v('company'), role: v('role'), link: v('link'), source: v('source'), status: v('status'), location: v('location'), salary: v('salary'), title: host.shadowRoot.querySelector('h3').textContent };
  });
  const tcheck = (name, ok, got) => { checks++; if (!ok) failures++; console.log(`${ok ? '✓' : '✗'} tracker: ${name}${ok ? '' : '  got ' + JSON.stringify(got)}`); };

  let page = await browser.newPage();
  await page.goto(base + 'greenhouse.html', { waitUntil: 'load' });
  await openDialog(base + 'greenhouse.html');
  let d = await readDialog(page);
  tcheck('greenhouse title → company/role', d && d.company === 'Acme' && d.role === 'Senior Flutter Engineer' && d.source === 'Company site' && d.status === 'Applied', d);
  await page.evaluate(() => {
    const host = Array.from(document.querySelectorAll('[data-job-autofill-ui]')).find((h) => h.shadowRoot && h.shadowRoot.getElementById('save'));
    host.shadowRoot.getElementById('save').click();
  });
  await new Promise((r) => setTimeout(r, 500));
  const calls = await sw.evaluate(() => globalThis.__trackerCalls);
  const saved = calls.find((c) => c.body.action === 'save');
  tcheck('save sends the row with the secret', saved && saved.body.secret === 'k' && saved.body.job.company === 'Acme' && saved.body.job.link === base + 'greenhouse.html', calls);
  const msg = await page.evaluate(() => {
    const host = Array.from(document.querySelectorAll('[data-job-autofill-ui]')).find((h) => h.shadowRoot && h.shadowRoot.getElementById('msg'));
    return host && host.shadowRoot.getElementById('msg').textContent;
  });
  tcheck('shows the sheet row', msg === 'Added as row 7.', msg);
  await page.close();

  page = await browser.newPage();
  await page.goto(base + 'lever.html', { waitUntil: 'load' });
  await openDialog(base + 'lever.html');
  d = await readDialog(page);
  tcheck('JSON-LD → company, location, salary', d && d.company === 'Acme Corp' && d.role === 'Lead Mobile Engineer' && d.location === 'Remote · Berlin, DE' && d.salary === 'EUR 70,000–90,000 / year', d);
  await page.close();

  page = await browser.newPage();
  await page.goto(base + 'linkedin.html', { waitUntil: 'load' });
  await page.click('#submit-app');
  await new Promise((r) => setTimeout(r, 1500));
  d = await readDialog(page);
  tcheck('pressing "Submit application" offers to add it', d && /Add this application/.test(d.title), d);
  await page.close();
}

await browser.close();
server.close();
console.log(failures ? `\n${failures} problem(s) in ${checks} checks` : `\nAll ${checks} checks passed`);
process.exit(failures ? 1 : 0);
