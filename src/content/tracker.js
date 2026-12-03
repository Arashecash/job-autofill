/*
 * "Add to tracker": reads the job (company, role, location...) from the page,
 * shows a small editable form, and sends it to the Google Sheets web app via
 * the background worker. Optional prompt when the user presses Submit/Apply.
 */
(function (root) {
  'use strict';
  const JA = root.JA;
  if (JA.tracker) return;

  const SOURCES = ['LinkedIn', 'LinkedIn post', 'Himalayas', 'Jobgether', 'We Work Remotely', 'Remote OK', 'Wellfound', 'Remotive',
    'Talent platform', 'Agency', 'Company site', 'Referral', 'Cold outreach', 'Other'];
  const STATUSES = ['To apply', 'Applied', 'HR screen', 'Tech interview', 'Live coding', 'Final interview', 'Offer', 'Rejected', 'Ghosted', 'Withdrawn'];
  const SOURCE_BY_HOST = [
    [/linkedin\.com$/, 'LinkedIn'], [/himalayas\.app$/, 'Himalayas'], [/jobgether\.com$/, 'Jobgether'],
    [/weworkremotely\.com$/, 'We Work Remotely'], [/remoteok\.(com|io)$/, 'Remote OK'], [/(wellfound|angel)\.co(m)?$/, 'Wellfound'],
    [/remotive\.(com|io)$/, 'Remotive'], [/(turing|toptal|arc\.dev|andela|lemon\.io|braintrust)/, 'Talent platform'],
  ];
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const titleCase = (slug) => clean(String(slug || '').replace(/[-_]+/g, ' ')).replace(/\b\w/g, (c) => c.toUpperCase());

  function jsonLdJob() {
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      let data;
      try { data = JSON.parse(s.textContent); } catch (e) { continue; }
      const list = [].concat(data['@graph'] || data);
      const job = list.find((x) => x && /JobPosting/i.test([].concat(x['@type'] || '').join(' ')));
      if (job) return job;
    }
    return null;
  }

  function locationOf(job) {
    if (!job) return '';
    const parts = [];
    if (/TELECOMMUTE/i.test(job.jobLocationType || '')) parts.push('Remote');
    for (const l of [].concat(job.jobLocation || [])) {
      const a = (l && l.address) || {};
      const country = typeof a.addressCountry === 'object' ? a.addressCountry.name : a.addressCountry;
      const s = [a.addressLocality, country].filter(Boolean).join(', ');
      if (s && !parts.includes(s)) parts.push(s);
    }
    const req = [].concat(job.applicantLocationRequirements || []).map((r) => r && r.name).filter(Boolean);
    if (req.length) parts.push(req.join(' / '));
    return parts.join(' · ');
  }

  function salaryOf(job) {
    const b = job && job.baseSalary;
    if (!b || !b.value) return '';
    const v = b.value;
    const n = (x) => (x ? Number(x).toLocaleString('en-US') : '');
    const range = v.minValue || v.maxValue ? [n(v.minValue), n(v.maxValue)].filter(Boolean).join('–') : n(v.value);
    return clean(`${b.currency || ''} ${range} ${v.unitText ? '/ ' + v.unitText.toLowerCase() : ''}`);
  }

  function jobLink() {
    const u = new URL(location.href);
    const li = u.hostname.endsWith('linkedin.com') && (u.searchParams.get('currentJobId') || (u.pathname.match(/\/jobs\/view\/(\d+)/) || [])[1]);
    if (li) return `https://www.linkedin.com/jobs/view/${li}/`;
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical && canonical.href && !/linkedin\.com/.test(location.hostname)) {
      try { if (new URL(canonical.href).hostname === u.hostname) return canonical.href; } catch (e) { /* ignore */ }
    }
    u.hash = '';
    for (const k of Array.from(u.searchParams.keys())) if (/^utm_|^gh_src$|^lever-/.test(k)) u.searchParams.delete(k);
    return u.toString();
  }

  /** Best guess at company / role / location / source for the current page. */
  function jobInfo() {
    const job = jsonLdJob();
    const host = location.hostname.replace(/^www\./, '');
    const path = location.pathname.split('/').filter(Boolean);
    const meta = (p) => (document.querySelector(`meta[property="${p}"], meta[name="${p}"]`) || {}).content || '';
    let company = clean(job && job.hiringOrganization && (job.hiringOrganization.name || job.hiringOrganization));
    let role = clean(job && job.title);
    const title = clean(document.title);

    // Known job boards: company is in the URL, role in the title.
    if (!company) {
      if (/greenhouse\.io$/.test(host) && path[0]) company = titleCase(path[0] === 'embed' ? new URL(location.href).searchParams.get('for') : path[0]);
      else if (/lever\.co$/.test(host) && path[0]) company = titleCase(path[0]);
      else if (/ashbyhq\.com$/.test(host) && path[0]) company = titleCase(decodeURIComponent(path[0]));
      else if (/myworkdayjobs\.com$/.test(host)) company = titleCase(host.split('.')[0]);
      else if (/workable\.com$/.test(host) && path[0]) company = titleCase(path[0]);
      else if (/smartrecruiters\.com$/.test(host) && path[0]) company = titleCase(path[0]);
    }
    let m;
    if (!role && (m = title.match(/^Job Application for (.+?) at (.+)$/i))) { role = m[1]; company = company || m[2]; }
    if (/linkedin\.com$/.test(host)) {
      const top = document.querySelector('.job-details-jobs-unified-top-card__job-title, .jobs-unified-top-card__job-title, .top-card-layout__title');
      const comp = document.querySelector('.job-details-jobs-unified-top-card__company-name, .jobs-unified-top-card__company-name, .topcard__org-name-link');
      role = role || clean(top && top.textContent);
      company = company || clean(comp && comp.textContent);
      if (!role && (m = title.match(/^(?:\(\d+\)\s*)?(.+?)\s*\|\s*(.+?)\s*\|\s*LinkedIn/))) { role = m[1]; company = company || m[2]; }
    }
    if (!role) {
      const og = clean(meta('og:title'));
      const h1 = clean((document.querySelector('h1') || {}).textContent);
      role = h1 && h1.length < 120 ? h1 : og || title;
    }
    if (!company) company = clean(meta('og:site_name')) || titleCase(host.split('.').slice(-2, -1)[0]);
    // Strip "at Company" / "- Company" tails from the role.
    if (company) role = role.replace(new RegExp(`\\s*(?:at|@|[-–|·])\\s*${company.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'), '');

    let source = 'Company site';
    for (const [re, s] of SOURCE_BY_HOST) if (re.test(host)) { source = s; break; }
    const bodyText = (document.body.innerText || '').slice(0, 20000);
    let loc = locationOf(job);
    if (!loc && /\bremote\b/i.test(title + ' ' + role)) loc = 'Remote';
    if (!loc && /\bfully remote|100% remote|remote[- ]first\b/i.test(bodyText)) loc = 'Remote';

    return {
      date: new Date().toISOString().slice(0, 10),
      company: clean(company), role: clean(role).slice(0, 150), link: jobLink(), source,
      location: loc, salary: salaryOf(job), status: 'Applied', notes: '',
    };
  }

  // ------------------------------------------------------------- dialog UI
  let host = null;
  function close() { if (host) { host.remove(); host = null; } }

  async function dialog(opts = {}) {
    if (window.top !== window) return false;
    close();
    const info = Object.assign(jobInfo(), opts.job || {});
    host = document.createElement('div');
    host.setAttribute('data-job-autofill-ui', '');
    host.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483647;';
    const sh = host.attachShadow({ mode: 'open' });
    const opt = (list, v) => list.map((x) => `<option${x === v ? ' selected' : ''}>${x}</option>`).join('');
    const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    sh.innerHTML = `
      <style>
        .d{font:13px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;background:#fff;color:#1d2125;width:330px;padding:14px 16px;
           border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.25);border-top:4px solid #22a06b}
        h3{margin:0 0 8px;font-size:14px} .x{float:right;cursor:pointer;opacity:.6;border:0;background:none;font-size:14px}
        label{display:block;font-size:11px;color:#626f86;margin-top:6px}
        input,select,textarea{width:100%;box-sizing:border-box;font:inherit;padding:5px 7px;border:1px solid #c7ccd4;border-radius:6px;margin-top:2px;color:#1d2125;background:#fff}
        textarea{height:44px;resize:vertical} .row{display:flex;gap:8px} .row>div{flex:1}
        .b{margin-top:10px;display:flex;gap:8px;align-items:center}
        button.p{background:#22a06b;color:#fff;border:0;border-radius:7px;padding:7px 14px;font-weight:600;cursor:pointer}
        button.s{background:none;border:1px solid #c7ccd4;border-radius:7px;padding:6px 12px;cursor:pointer}
        .msg{font-size:12px;margin-top:8px} .warn{color:#a54800} .ok{color:#216e4e} .err{color:#ae2e24}
      </style>
      <div class="d">
        <button class="x" title="Close">✕</button>
        <h3>${opts.auto ? 'Add this application to your tracker?' : 'Add to job tracker'}</h3>
        <div class="msg warn" id="dup" hidden></div>
        <div class="row"><div><label>Company</label><input id="company" value="${esc(info.company)}"></div>
          <div><label>Date applied</label><input id="date" type="date" value="${esc(info.date)}"></div></div>
        <label>Role</label><input id="role" value="${esc(info.role)}">
        <label>Job link</label><input id="link" value="${esc(info.link)}">
        <div class="row"><div><label>Source</label><select id="source">${opt(SOURCES, info.source)}</select></div>
          <div><label>Status</label><select id="status">${opt(STATUSES, info.status)}</select></div></div>
        <div class="row"><div><label>Country / remote type</label><input id="location" value="${esc(info.location)}"></div>
          <div><label>Salary range</label><input id="salary" value="${esc(info.salary)}"></div></div>
        <label>Notes</label><textarea id="notes">${esc(info.notes)}</textarea>
        <div class="b"><button class="p" id="save">Save to sheet</button><button class="s" id="cancel">${opts.auto ? 'Not now' : 'Cancel'}</button></div>
        <div class="msg" id="msg"></div>
      </div>`;
    document.documentElement.appendChild(host);
    const $ = (id) => sh.getElementById(id);
    sh.querySelector('.x').onclick = close;
    $('cancel').onclick = close;
    // Keep the page's own keyboard shortcuts away from our inputs.
    sh.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') close(); }, true);

    const read = () => Object.fromEntries(['company', 'date', 'role', 'link', 'source', 'status', 'location', 'salary', 'notes'].map((k) => [k, $(k).value.trim()]));
    chrome.runtime.sendMessage({ type: 'tracker', action: 'lookup', job: read() }).then((r) => {
      if (!host || !r) return;
      if (r.error) { $('msg').className = 'msg err'; $('msg').textContent = r.error; return; }
      if (r.found) {
        $('dup').hidden = false;
        $('dup').textContent = `Already in your tracker (row ${r.row}${r.values && r.values.status ? ', ' + r.values.status : ''}${r.values && r.values.date ? ', ' + r.values.date : ''}). Saving updates that row.`;
        $('save').textContent = 'Update row';
      }
    }).catch(() => {});

    $('save').onclick = async () => {
      const job = read();
      if (!job.company) { $('msg').className = 'msg err'; $('msg').textContent = 'Company is required.'; return; }
      $('save').disabled = true;
      $('msg').className = 'msg';
      $('msg').textContent = 'Saving…';
      const r = await chrome.runtime.sendMessage({ type: 'tracker', action: 'save', job }).catch((e) => ({ error: String(e) }));
      if (!r || r.error || !r.ok) {
        $('save').disabled = false;
        $('msg').className = 'msg err';
        $('msg').textContent = (r && (r.error || 'Not saved')) || 'Not saved';
        return;
      }
      $('msg').className = 'msg ok';
      $('msg').textContent = r.updated ? `Updated row ${r.row}.` : `Added as row ${r.row}.`;
      sessionStorage.setItem('ja-tracked:' + location.pathname, '1');
      setTimeout(close, 1800);
    };
    return true;
  }

  // -------------------------------------------- optional prompt on submit
  const SUBMIT_RE = /^(submit( your)?( application)?|send( application)?|complete application|finish|review and submit|bewerbung (absenden|senden)|jetzt bewerben|absenden|ba[şs]vur(u yap|uyu g[öo]nder)?|g[öo]nder|solliciteer|postuler|enviar( solicitud)?)$/i;
  let lastPrompt = 0;

  async function maybePrompt() {
    const { settings } = await JA.storage.load();
    if (!settings.trackerAskOnSubmit || !settings.trackerUrl) return;
    if (Date.now() - lastPrompt < 20000) return;
    if (sessionStorage.getItem('ja-tracked:' + location.pathname)) return;
    lastPrompt = Date.now();
    // Ask from the top frame so the dialog isn't clipped inside an iframe.
    setTimeout(() => chrome.runtime.sendMessage({ type: 'tracker-prompt' }).catch(() => {}), 800);
  }

  document.addEventListener('submit', (e) => { if (e.isTrusted) maybePrompt(); }, true);
  document.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    const b = e.target.closest && e.target.closest('button, input[type="submit"], [role="button"], a.button');
    if (!b) return;
    const text = clean(b.value || b.getAttribute('aria-label') || b.textContent);
    if (text && text.length < 40 && SUBMIT_RE.test(text)) maybePrompt();
  }, true);

  JA.tracker = { jobInfo, dialog, close, SOURCES, STATUSES };
})(globalThis);
