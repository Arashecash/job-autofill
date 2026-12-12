/*
 * Entry points called by the background worker:
 *   JA.run({ manual })      fill every recognised field in this frame
 *   JA.insert(text)         put text at the caret of the focused field
 * plus the Text Blaze style "/l" shortcut expansion while typing.
 */
(function (root) {
  'use strict';
  const JA = root.JA;
  if (JA.loaded) return;
  JA.loaded = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let running = false;

  function isRequired(c) {
    const el = c.el;
    if (el.required || el.getAttribute('aria-required') === 'true') return true;
    if (c.els && c.els.some((e) => e.required)) return true;
    return /\*\s*$|\(required\)|\brequired\b/i.test(c.texts.label || c.texts.context || '');
  }

  function describeForAI(c, i) {
    const q = [c.texts.label, c.texts.aria, c.texts.context, c.texts.placeholder && `(placeholder: ${c.texts.placeholder})`, c.texts.describedBy]
      .filter(Boolean).join(' | ').slice(0, 500) || c.texts.attr;
    const f = { index: i, question: q, type: c.kind === 'listbutton' ? 'select' : c.kind, required: isRequired(c) };
    if (c.options) f.options = c.options.map((o) => o.text).filter((t) => t && !/^(select|choose|--)/i.test(t)).slice(0, 80);
    if (c.el.maxLength > 0) f.maxLength = c.el.maxLength;
    if (c.el.type === 'number' || c.el.type === 'date') f.format = c.el.type;
    return f;
  }

  // Your address goes in the first Country/State/City... of a form. Later ones
  // usually belong to a job or school in the history sections.
  const ONCE_KEYS = new Set(['country', 'state', 'city', 'district', 'postalCode', 'street', 'houseNumber', 'addressLine1', 'addressLine2', 'location']);

  async function run() {
    if (running) return { busy: true };
    running = true;
    try {
      const { profile, snippets, settings } = await JA.storage.load();
      const controls = JA.detect.collect(document);
      if (!controls.length) return { controls: 0 };
      const { fills, rest } = JA.match.plan(controls, profile, snippets);
      const result = { controls: controls.length, filled: 0, ai: 0, review: 0, skipped: 0, failed: 0, aiError: null };
      const used = new Map(); // form -> address keys already given a control
      const firstUse = (f) => {
        if (!ONCE_KEYS.has(f.key)) return true;
        const scope = f.control.scope;
        if (!used.has(scope)) used.set(scope, new Set());
        const keys = used.get(scope);
        if (keys.has(f.key)) return false;
        keys.add(f.key);
        return true;
      };
      const seen = new Set(controls.map((c) => c.el));

      const fillAll = async (batch) => {
        let filled = 0;
        for (const f of batch) {
          const c = f.control;
          if (!firstUse(f)) continue;
          if (!settings.overwrite && !JA.fill.isEmpty(c)) { result.skipped++; continue; }
          let ok = false;
          try { ok = await JA.fill.fillControl(c, f.value, f.key); } catch (e) { console.warn('[Job Autofill]', e); }
          if (ok) {
            result.filled++;
            filled++;
            if (settings.highlight) JA.ui.mark(c, f.source, `Job Autofill: ${f.key}`);
          } else {
            result.failed++;
            rest.push(c);
          }
          if (c.kind === 'combobox' || c.kind === 'listbutton') await sleep(80);
        }
        return filled;
      };

      let filled = await fillAll(fills);
      // Picking a country often enables the State list, or a choice reveals a
      // follow-up question: look again for controls that appeared or were enabled.
      for (let pass = 0; pass < 2 && filled; pass++) {
        await sleep(400);
        const more = JA.detect.collect(document).filter((c) => !seen.has(c.el));
        if (!more.length) break;
        for (const c of more) { seen.add(c.el); controls.push(c); }
        const next = JA.match.plan(more, profile, snippets);
        rest.push(...next.rest);
        filled = await fillAll(next.fills);
      }

      // Ask Claude about what the rules could not place.
      let open = rest.filter((c) => c.kind !== 'checkbox' && JA.fill.isEmpty(c));
      if (!settings.draftFreeText) open = open.filter((c) => c.kind !== 'textarea');
      if (settings.useAI && settings.apiKey && open.length) {
        const fields = open.map(describeForAI);
        const resp = await chrome.runtime.sendMessage({
          type: 'ai-fill', fields, page: { title: document.title, url: location.href, heading: (document.querySelector('h1')?.textContent || '').trim().slice(0, 200),
            text: settings.draftFreeText ? (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 6000) : '' },
        }).catch((e) => ({ error: String(e) }));
        if (resp && resp.error) result.aiError = resp.error;
        for (const a of (resp && resp.answers) || []) {
          const c = open[a.index];
          if (!c || a.value == null || a.value === '') continue;
          let ok = false;
          try { ok = await JA.fill.fillControl(c, String(a.value), c.knownKey || 'ai'); } catch (e) { console.warn('[Job Autofill]', e); }
          if (ok) {
            result.ai++;
            if (settings.highlight) JA.ui.mark(c, 'ai', 'Job Autofill: suggested by Claude, please review');
          }
        }
      }

      for (const c of controls) {
        if (c.kind === 'checkbox' || !isRequired(c) || !JA.fill.isEmpty(c)) continue;
        result.review++;
        if (settings.highlight) JA.ui.mark(c, 'review', 'Job Autofill: needs your input');
      }
      return result;
    } finally {
      running = false;
    }
  }

  function deepActive() {
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }

  function insert(text) {
    const el = deepActive();
    if (!el || el === document.body) return false;
    return JA.fill.insertAtCaret(el, text);
  }

  // ------------------------------------------------ "/l" shortcut expansion
  let cache = null;
  async function data() {
    if (!cache) cache = await JA.storage.load();
    return cache;
  }
  chrome.storage.onChanged.addListener(() => { cache = null; });

  function textBeforeCaret(el) {
    if (el.isContentEditable) {
      const sel = getSelection();
      if (!sel.rangeCount || !sel.isCollapsed) return null;
      const n = sel.anchorNode;
      return n && n.nodeType === 3 ? n.nodeValue.slice(0, sel.anchorOffset) : null;
    }
    if (typeof el.selectionStart !== 'number' || el.selectionStart !== el.selectionEnd) return null;
    return el.value.slice(0, el.selectionStart);
  }

  document.addEventListener('input', async (e) => {
    const el = e.composedPath ? e.composedPath()[0] : e.target;
    if (!el || !(el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
    if (e.inputType && !e.inputType.startsWith('insert')) return;
    if (!e.isTrusted) return; // ignore our own synthetic events
    const before = textBeforeCaret(el);
    if (!before || before.length > 5000) return;
    const { snippets, profile, settings } = await data();
    if (!settings.expandShortcuts) return;
    let best = null;
    for (const s of snippets) {
      const sc = (s.shortcut || '').trim();
      if (!sc || !before.endsWith(sc)) continue;
      const prev = before.charAt(before.length - sc.length - 1);
      if (prev && !/\s/.test(prev)) continue;
      if (!best || sc.length > best.shortcut.length) best = s;
    }
    if (!best) return;
    const text = JA.render(best.text, profile);
    if (!text) return;
    JA.fill.insertAtCaret(el, text, best.shortcut.trim().length);
  }, true);

  JA.run = run;
  JA.insert = insert;
})(globalThis);
