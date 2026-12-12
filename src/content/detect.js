/*
 * Finds the fillable controls on the page and describes each one with the
 * text a person would read next to it: label, aria attributes, placeholder,
 * name/id, and the question around radio groups and yes/no buttons.
 */
(function (root) {
  'use strict';
  const JA = root.JA;

  const CONTROL_SEL = [
    'input', 'select', 'textarea',
    '[role="combobox"]', '[role="textbox"][contenteditable="true"]',
    'button[aria-haspopup="listbox"]',
  ].join(',');
  const SKIP_INPUT_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'image', 'file', 'password', 'search', 'range', 'color']);

  /** Lower-case, split camelCase and separators, strip accents (ş→s, ü→u, ı→i, ß→ss). */
  function norm(s) {
    if (!s) return '';
    return String(s)
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .replace(/ı/g, 'i').replace(/ß/g, 'ss')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[_\-.:[\]|*'’`]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    if (el.closest('[aria-hidden="true"], [hidden], [inert]')) return false;
    const rects = el.getClientRects();
    if (!rects.length) return false;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 || r.height > 0;
  }

  // Anti-bot "honeypot" fields: filling them gets the application flagged as spam.
  const HONEYPOT = /leave (this|it)?\s*(field\s*)?(empty|blank)|do ?n[o']?t fill|honey\s*pot|if you are (a )?human/i;
  function isHoneypot(el) {
    const label = (el.labels && el.labels[0] ? el.labels[0].textContent : '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.placeholder || '');
    if (HONEYPOT.test(label) || /honey\s*pot|hp_?field/i.test((el.name || '') + ' ' + (el.id || '') + ' ' + (el.className || ''))) return true;
    if (el.tabIndex === -1 && el.getAttribute('autocomplete') === 'off' && el.tagName === 'INPUT') {
      const r = el.getBoundingClientRect();
      if (r.right < 0 || r.bottom < 0 || r.width < 2 || r.height < 2 || r.left > innerWidth + 100) return true;
    }
    return false;
  }

  function isControl(el) {
    if (el.matches('input')) {
      const type = (el.type || 'text').toLowerCase();
      // Ant Design / rc-select dropdowns use <input type="search" role="combobox">.
      if (type === 'search' && (el.getAttribute('role') === 'combobox' || el.getAttribute('aria-haspopup') === 'listbox')) return true;
      return !SKIP_INPUT_TYPES.has(type);
    }
    return true;
  }

  /** Visible text inside node, ignoring text that belongs to form controls. */
  function textOf(node, max = 300) {
    if (!node) return '';
    const parts = [];
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
      acceptNode(t) {
        const p = t.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        if (p.closest('select, option, textarea, script, style, noscript, [role="listbox"], [role="option"], [aria-hidden="true"]')) {
          return NodeFilter.FILTER_REJECT;
        }
        return t.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    let len = 0;
    while (walker.nextNode() && len < max) {
      const v = walker.currentNode.nodeValue.trim();
      parts.push(v);
      len += v.length;
    }
    return parts.join(' ').replace(/\s+/g, ' ').slice(0, max).trim();
  }

  function idsText(ids) {
    if (!ids) return '';
    return ids.split(/\s+/).map((id) => textOf(document.getElementById(id))).filter(Boolean).join(' ');
  }

  function controlsIn(node) {
    return Array.from(node.querySelectorAll(CONTROL_SEL)).filter((c) => isControl(c));
  }

  /**
   * Climb from el while the ancestor holds no other control, and return the
   * first meaningful text found: that is almost always the field's label or question.
   */
  function contextText(el, members) {
    const own = new Set(members || [el]);
    let node = el.parentElement;
    for (let depth = 0; node && depth < 7 && node !== document.body; depth++, node = node.parentElement) {
      const others = controlsIn(node).filter((c) => !own.has(c) && !own.has(c.closest('[role="combobox"]')) && c.type !== 'hidden');
      if (others.length) {
        // The container now has a sibling field. Look at text that sits
        // just before our branch (a heading/label sibling) and stop.
        return prevText(el, node);
      }
      const t = textOf(node);
      if (/[a-zÀ-ɏ]{2,}/i.test(t)) return t;
    }
    return '';
  }

  /** Text of the nearest previous sibling of el's branch inside container. */
  function prevText(el, container) {
    let branch = el;
    while (branch.parentElement && branch.parentElement !== container) branch = branch.parentElement;
    let sib = branch.previousElementSibling;
    for (let i = 0; sib && i < 2; i++, sib = sib.previousElementSibling) {
      if (controlsIn(sib).length) break;
      const t = textOf(sib, 200);
      if (t) return t;
    }
    return '';
  }

  function labelText(el) {
    const parts = [];
    if (el.labels && el.labels.length) {
      for (const l of el.labels) parts.push(textOf(l));
    }
    if (!parts.join('').trim() && el.id) {
      try {
        const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (l) parts.push(textOf(l));
      } catch (e) { /* ignore */ }
    }
    return parts.join(' ').trim();
  }

  function baseTexts(el, members) {
    const attr = [el.name, el.id, el.getAttribute('data-automation-id'), el.getAttribute('data-testid'), el.getAttribute('data-qa')]
      .filter(Boolean).join(' ');
    const label = labelText(el);
    return {
      label,
      aria: [el.getAttribute('aria-label'), idsText(el.getAttribute('aria-labelledby'))].filter(Boolean).join(' '),
      placeholder: el.getAttribute('placeholder') || '',
      attr,
      context: label ? '' : contextText(el, members),
      describedBy: idsText(el.getAttribute('aria-describedby')),
    };
  }

  function optionLabel(input) {
    const l = labelText(input) || input.getAttribute('aria-label') || '';
    if (l) return l;
    // <label><input> Yes</label> without for= is covered by .labels; else take next text.
    const next = input.nextSibling;
    if (next && next.nodeType === 3 && next.nodeValue.trim()) return next.nodeValue.trim();
    if (input.nextElementSibling) return textOf(input.nextElementSibling, 80);
    return input.value || '';
  }

  function groupQuestion(inputs, optionTexts) {
    const labels = optionTexts || inputs.map(optionLabel);
    const first = inputs[0];
    const fs = first.closest('fieldset');
    if (fs) {
      const lg = fs.querySelector('legend');
      if (lg && textOf(lg)) return textOf(lg);
    }
    const rg = first.closest('[role="radiogroup"], [role="group"]');
    if (rg) {
      const t = [rg.getAttribute('aria-label'), idsText(rg.getAttribute('aria-labelledby'))].filter(Boolean).join(' ');
      if (t) return t;
    }
    // Climb until the ancestor contains exactly this group, then strip option labels.
    const own = new Set(inputs);
    let node = first.parentElement;
    let best = '';
    for (let depth = 0; node && depth < 8 && node !== document.body; depth++, node = node.parentElement) {
      if (!inputs.every((i) => node.contains(i))) continue;
      const others = controlsIn(node).filter((c) => !own.has(c));
      if (others.length) return best || prevText(first, node);
      let t = textOf(node, 400);
      for (const ol of labels) {
        if (ol) t = t.replace(ol, ' ');
      }
      t = t.replace(/\s+/g, ' ').trim();
      if (/[a-z]{3,}/i.test(t)) { best = t; break; }
    }
    return best;
  }

  /** Ashby/Lever style yes/no answered by two or three toggle buttons. */
  function findButtonGroups(scope, seen) {
    const groups = [];
    const buttons = Array.from(scope.querySelectorAll('button, [role="button"]'))
      .filter((b) => /^(yes|no|evet|hay[ıi]r|ja|nein|nee)$/i.test((b.textContent || '').trim()) && isVisible(b));
    const parents = new Set(buttons.map((b) => b.parentElement));
    for (const p of parents) {
      if (seen.has(p)) continue;
      const btns = Array.from(p.children).filter((c) => buttons.includes(c));
      if (btns.length < 2) continue;
      seen.add(p);
      groups.push({ kind: 'buttons', el: p, els: btns, options: btns.map((b) => ({ text: b.textContent.trim(), el: b })), texts: { context: groupQuestion(btns, btns.map((b) => b.textContent.trim())) } });
    }
    return groups;
  }

  /** Collect fillable controls in document (one frame). */
  function collect(doc = document) {
    const out = [];
    const radioGroups = new Map();
    const seenParents = new Set();
    for (const el of doc.querySelectorAll(CONTROL_SEL)) {
      if (!isControl(el) || el.disabled || el.readOnly && el.tagName !== 'BUTTON' && el.getAttribute('role') !== 'combobox') continue;
      if (el.closest('[data-job-autofill-ui]')) continue;
      if (isHoneypot(el)) continue;
      const type = (el.type || '').toLowerCase();
      if (type === 'radio' || type === 'checkbox') {
        const vis = isVisible(el) || (el.labels && Array.from(el.labels).some(isVisible)) || isVisible(el.parentElement);
        if (!vis) continue;
        if (type === 'radio') {
          const key = (el.form ? 'f' : 'd') + ':' + (el.name || el.closest('[role="radiogroup"]')?.id || Math.random());
          if (!radioGroups.has(key)) radioGroups.set(key, []);
          radioGroups.get(key).push(el);
          continue;
        }
        out.push({ kind: 'checkbox', el, texts: Object.assign(baseTexts(el), { label: optionLabel(el) }) });
        continue;
      }
      // A combobox wrapper (role=combobox) that contains an input: describe the input only.
      if (el.getAttribute('role') === 'combobox' && el.tagName !== 'INPUT' && el.querySelector('input')) continue;
      if (!isVisible(el)) continue;
      let kind = 'text';
      if (el.tagName === 'SELECT') kind = 'select';
      else if (el.tagName === 'TEXTAREA' || el.isContentEditable) kind = 'textarea';
      else if (el.tagName === 'BUTTON') kind = 'listbutton';
      else if (el.getAttribute('role') === 'combobox' || el.getAttribute('aria-autocomplete') === 'list' ||
        el.closest('[role="combobox"]')) kind = 'combobox';
      const c = { kind, el, texts: baseTexts(el) };
      if (kind === 'select') {
        c.options = Array.from(el.options).map((o) => ({ text: o.text.trim(), value: o.value, el: o })).filter((o) => o.text || o.value);
      }
      if (kind === 'listbutton') {
        // Workday: the button's own text is the current selection; the label sits outside.
        c.texts.context = c.texts.context || contextText(el);
      }
      out.push(c);
    }
    for (const inputs of radioGroups.values()) {
      out.push({
        kind: 'radio', el: inputs[0], els: inputs,
        options: inputs.map((i) => ({ text: optionLabel(i), value: i.value, el: i })),
        texts: Object.assign(baseTexts(inputs[0], inputs), { label: '', context: groupQuestion(inputs) }),
      });
    }
    out.push(...findButtonGroups(doc.body || doc, seenParents));
    for (const c of out) {
      c.scope = c.el.closest('form') || doc.body;
      c.norm = {};
      for (const [k, v] of Object.entries(c.texts)) c.norm[k] = norm(v);
      c.ac = (c.el.getAttribute && c.el.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/).filter((t) => t && !/^(section-|shipping|billing|home|work|mobile|on|off)/.test(t));
      c.display = (c.texts.label || c.texts.aria || c.texts.context || c.texts.placeholder || c.texts.attr || '').slice(0, 160);
    }
    return out;
  }

  JA.detect = { collect, norm, textOf, isVisible };
})(globalThis);
