(async function () {
  'use strict';
  const JA = globalThis.JA;
  const $ = (s) => document.querySelector(s);
  let state = await JA.storage.load();

  // ------------------------------------------------------------ save helper
  let saveTimer;
  function save(part) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      await JA.storage.save(part || { profile: state.profile, snippets: state.snippets, settings: state.settings });
      $('#saved').hidden = false;
      clearTimeout(save._h);
      save._h = setTimeout(() => { $('#saved').hidden = true; }, 1200);
    }, 300);
  }

  function el(tag, attrs, children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v);
    }
    for (const c of children || []) e.append(c);
    return e;
  }

  // ---------------------------------------------------------------- profile
  function renderProfile() {
    const root = $('#profileGroups');
    root.textContent = '';
    const groups = new Map();
    for (const f of JA.FIELDS) {
      if (!groups.has(f.group)) groups.set(f.group, []);
      groups.get(f.group).push(f);
    }
    for (const [name, fields] of groups) {
      const grid = el('div', { class: 'grid' });
      for (const f of fields) {
        let input;
        const onchange = (e) => { state.profile[f.key] = e.target.value; save(); };
        if (f.options) {
          input = el('select', { oninput: onchange }, f.options.map((o) => el('option', { value: o, text: o === '' ? '—' : o[0].toUpperCase() + o.slice(1) })));
        } else if (f.input === 'textarea') {
          input = el('textarea', { oninput: onchange, placeholder: f.placeholder || '' });
        } else {
          input = el('input', { type: f.input === 'date' ? 'date' : f.input === 'email' ? 'email' : 'text', oninput: onchange, placeholder: f.placeholder || '' });
        }
        input.value = state.profile[f.key] || '';
        grid.append(el('label', { class: f.input === 'textarea' ? 'wide' : '' }, [f.label, input]));
      }
      root.append(el('fieldset', {}, [el('legend', { text: name }), grid]));
    }
  }

  // --------------------------------------------------------------- snippets
  function renderSnippets() {
    const root = $('#snippetList');
    root.textContent = '';
    state.snippets.forEach((s, i) => {
      const upd = (k) => (e) => { s[k] = e.target.value; save(); };
      const row = el('div', { class: 'snippet' }, [
        el('input', { placeholder: 'Title', value: s.title || '', oninput: upd('title') }),
        el('input', { placeholder: 'Shortcut, e.g. /l', value: s.shortcut || '', oninput: upd('shortcut') }),
        el('input', { placeholder: 'Keywords: why do you want, motivation', value: s.keywords || '', oninput: upd('keywords') }),
        el('button', { class: 'del', title: 'Delete', text: 'Delete', onclick: () => { state.snippets.splice(i, 1); save(); renderSnippets(); } }),
        el('textarea', { placeholder: 'Text. Use {{linkedin}}, {{fullName}}, etc.', oninput: upd('text') }),
      ]);
      row.querySelector('textarea').value = s.text || '';
      root.append(row);
    });
  }
  $('#addSnippet').addEventListener('click', () => {
    state.snippets.push({ id: 's-' + Date.now().toString(36), title: '', shortcut: '', keywords: '', text: '' });
    save();
    renderSnippets();
    $('#snippetList').lastElementChild.querySelector('input').focus();
  });

  // --------------------------------------------------------------- settings
  function renderSettings() {
    for (const input of document.querySelectorAll('[data-setting]')) {
      const k = input.dataset.setting;
      if (input.type === 'checkbox') input.checked = !!state.settings[k];
      else input.value = state.settings[k] || '';
      input.oninput = input.onchange = () => {
        state.settings[k] = input.type === 'checkbox' ? input.checked : input.value.trim();
        save();
      };
    }
  }
  $('#shortcutsLink').addEventListener('click', (e) => { e.preventDefault(); chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }); });
  $('#testKey').addEventListener('click', async () => {
    $('#testResult').textContent = 'Testing…';
    const r = await chrome.runtime.sendMessage({ type: 'ai-test', settings: state.settings });
    $('#testResult').textContent = r && r.ok ? `Works (${r.model}).` : `Failed: ${(r && r.error) || 'no answer'}`;
  });

  // ----------------------------------------------------------------- backup
  $('#export').addEventListener('click', () => {
    const settings = Object.assign({}, state.settings, { apiKey: '' });
    const blob = new Blob([JSON.stringify({ app: 'job-autofill', version: 1, profile: state.profile, snippets: state.snippets, settings }, null, 2)], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: 'job-autofill-profile.json' });
    a.click();
  });
  $('#import').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.profile) state.profile = Object.assign({}, JA.DEFAULT_PROFILE, data.profile);
      if (Array.isArray(data.snippets)) state.snippets = data.snippets;
      if (data.settings) state.settings = Object.assign({}, JA.DEFAULT_SETTINGS, data.settings, { apiKey: data.settings.apiKey || state.settings.apiKey });
      await JA.storage.save({ profile: state.profile, snippets: state.snippets, settings: state.settings });
      renderAll();
      alert('Imported.');
    } catch (err) {
      alert('Could not read that file: ' + err.message);
    }
    e.target.value = '';
  });
  $('#reset').addEventListener('click', async () => {
    if (!confirm('Delete your profile, answers and settings from this browser?')) return;
    await chrome.storage.local.clear();
    state = await JA.storage.load();
    await JA.storage.save(state);
    renderAll();
  });

  // ---------------------------------------------------------------- tracker
  function randomSecret() {
    const b = new Uint8Array(18);
    crypto.getRandomValues(b);
    return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  }
  if (!state.settings.trackerSecret) {
    state.settings.trackerSecret = randomSecret();
    JA.storage.save({ settings: state.settings });
  }
  $('#newSecret').addEventListener('click', () => {
    if (state.settings.trackerUrl && !confirm('A new key means you must copy the script into Apps Script again and redeploy. Continue?')) return;
    state.settings.trackerSecret = randomSecret();
    save();
    renderSettings();
  });
  $('#copyScript').addEventListener('click', async () => {
    const code = await (await fetch(chrome.runtime.getURL('tracker/Code.gs'))).text();
    await navigator.clipboard.writeText(code.replace('__SECRET__', state.settings.trackerSecret));
    $('#trackerResult').textContent = 'Script copied with your secret key.';
  });
  $('#testTracker').addEventListener('click', async () => {
    $('#trackerResult').textContent = 'Testing…';
    const r = await chrome.runtime.sendMessage({ type: 'tracker', action: 'ping', settings: state.settings });
    $('#trackerResult').textContent = r && r.ok ? `Connected to "${r.spreadsheet}" → ${r.sheet}.` : `Failed: ${(r && r.error) || 'no answer'}`;
  });

  function renderAll() { renderProfile(); renderSnippets(); renderSettings(); }
  renderAll();
})();
