/* Outlines on filled / unfilled fields and a small result toast. */
(function (root) {
  'use strict';
  const JA = root.JA;
  const COLORS = { profile: '#22a06b', snippet: '#22a06b', ai: '#8f5bd6', review: '#e2a400' };
  const marked = new Set();

  function targetOf(c) {
    if (c.kind === 'radio' || c.kind === 'buttons') {
      return c.el.closest('fieldset, [role="radiogroup"]') || c.els[0].parentElement;
    }
    if (c.kind === 'combobox') {
      return c.el.closest('.ant-select, [class*="control"], [class*="container"]') || c.el;
    }
    return c.el;
  }

  function mark(c, kind, note) {
    const el = targetOf(c);
    if (!el || !el.style) return;
    if (!el.hasAttribute('data-ja-outline')) el.setAttribute('data-ja-outline', el.style.outline || '');
    el.style.outline = `2px solid ${COLORS[kind]}`;
    el.style.outlineOffset = '1px';
    if (note) el.setAttribute('data-ja-note', note);
    if (note && !el.title) { el.title = note; el.setAttribute('data-ja-title', '1'); }
    marked.add(el);
    const clear = () => unmark(el);
    el.addEventListener('focus', clear, { once: true, capture: true });
    el.addEventListener('mousedown', clear, { once: true, capture: true });
  }

  function unmark(el) {
    if (!el.hasAttribute('data-ja-outline')) return;
    el.style.outline = el.getAttribute('data-ja-outline');
    el.style.outlineOffset = '';
    el.removeAttribute('data-ja-outline');
    if (el.getAttribute('data-ja-title')) { el.title = ''; el.removeAttribute('data-ja-title'); }
    el.removeAttribute('data-ja-note');
    marked.delete(el);
  }

  function clearAll() { for (const el of Array.from(marked)) unmark(el); }

  let host;
  function toast(html, ms = 6000) {
    if (window.top !== window) return; // only the top frame shows the toast
    if (!host) {
      host = document.createElement('div');
      host.setAttribute('data-job-autofill-ui', '');
      host.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483647;';
      host.attachShadow({ mode: 'open' });
      document.documentElement.appendChild(host);
    }
    host.shadowRoot.innerHTML = `
      <style>
        .t{font:13px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;background:#1d2125;color:#fff;
           padding:12px 14px;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.25);max-width:320px}
        .t b{font-weight:600} .k{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:5px;vertical-align:0}
        .x{float:right;cursor:pointer;opacity:.7;margin-left:10px}
      </style>
      <div class="t"><span class="x" title="Close">✕</span>${html}</div>`;
    host.shadowRoot.querySelector('.x').onclick = () => { host.shadowRoot.innerHTML = ''; };
    const tr = host.shadowRoot.querySelector('[data-act="tracker"]');
    if (tr) tr.onclick = (e) => { e.preventDefault(); host.shadowRoot.innerHTML = ''; JA.tracker && JA.tracker.dialog(); };
    clearTimeout(host._t);
    if (ms) host._t = setTimeout(() => { if (host) host.shadowRoot.innerHTML = ''; }, ms);
  }

  JA.ui = { mark, clearAll, toast, COLORS };
})(globalThis);
