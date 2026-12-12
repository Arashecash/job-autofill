/*
 * Puts values into controls the way a person would, so React, Angular and
 * Vue forms notice: native value setters, input/change/blur events, real
 * clicks on radios, buttons and dropdown options.
 */
(function (root) {
  'use strict';
  const JA = root.JA;
  const norm = (s) => JA.detect.norm(s);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const PLACEHOLDER_OPT = /^(select|choose|please select|please choose|pick|--+|-|none selected|seciniz|bitte w[aä]hlen|selecteer|seleccione|s[ée]lectionner)\b|^\s*$/i;
  const YES_RE = /^(yes|y|true|evet|ja|oui|si)\b|^i (am|do|will|have|can|would)\b(?!.*\bnot\b)/;
  const NO_RE = /^(no|n|false|hayir|nein|nee|non)\b|^i (am not|do not|don ?t|will not|won ?t|cannot|can ?t|have not|haven ?t|would not)\b/;
  const DECLINE_RE = /decline|prefer not|don ?t wish|do not wish|not wish|do not want to (answer|say|disclose)|don ?t want to (answer|say|disclose)|not to (say|disclose|answer|identify|self identify)|rather not|choose not|not specified|i don ?t want/;

  const ALIASES = [
    ['turkey', 'turkiye', 'turkei', 'turquie', 'turquia', 'turkije', 'tr', 'tur', 'republic of turkey', 'turkiye cumhuriyeti'],
    ['united states', 'united states of america', 'usa', 'us', 'u s', 'america'],
    ['united kingdom', 'uk', 'u k', 'great britain', 'gb', 'england'],
    ['germany', 'deutschland', 'de', 'deu'],
    ['netherlands', 'the netherlands', 'holland', 'nederland', 'nl'],
    ['united arab emirates', 'uae', 'ae'],
    ['iran', 'iran islamic republic of', 'islamic republic of iran', 'ir'],
    ['male', 'man', 'm', 'erkek', 'mannlich', 'masculino', 'homme'],
    ['female', 'woman', 'f', 'kadin', 'weiblich', 'femenino', 'femme'],
    ['non binary', 'nonbinary', 'non-binary', 'genderqueer'],
    ['bachelor s degree', 'bachelors', 'bachelor', 'bachelor s', 'bsc', 'b sc', 'bs', 'b s', 'ba', 'b a', 'undergraduate', 'lisans', 'b s in computer'],
    ['master s degree', 'masters', 'master', 'master s', 'msc', 'm sc', 'ms', 'm s', 'ma', 'yuksek lisans'],
    ['mobile', 'cell', 'cellular', 'mobile phone', 'cep'],
  ];
  const aliasOf = new Map();
  for (const group of ALIASES) for (const a of group) aliasOf.set(a, group);

  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function numberRangeScore(n, text) {
    let m;
    if ((m = text.match(/(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)/))) return n >= +m[1] && n <= +m[2] ? 90 : 0;
    if ((m = text.match(/(\d+)\s*\+/)) || (m = text.match(/\b(?:more than|over|at least|above|min(?:imum)?)\s*(\d+)/))) return n >= +m[1] ? 85 : 0;
    if ((m = text.match(/\b(?:less than|under|below|fewer than)\s*(\d+)/))) return n < +m[1] ? 85 : 0;
    if ((m = text.match(/^(\d+)\b/))) return +m[1] === n ? 95 : 0;
    return 0;
  }

  /** Pick the option that best expresses value. Returns {option, score} or null. */
  function matchOption(options, value) {
    const v = norm(value);
    if (!v) return null;
    const vAlias = aliasOf.get(v);
    const isNum = /^\d+(\.\d+)?$/.test(v) ? parseFloat(v) : null;
    const phoneCode = /^\+?\d{1,4}$/.test(value.trim()) && value.trim().startsWith('+') ? value.trim() : null;
    let best = null;
    for (const o of options) {
      const t = norm(o.text);
      const ov = norm(o.value);
      if (!t && !ov) continue;
      if (PLACEHOLDER_OPT.test(o.text || '') && !ov) continue;
      let s = 0;
      if (t === v || ov === v) s = 100;
      else if (vAlias && (vAlias.includes(t) || vAlias.includes(ov))) s = 95;
      else if (v === 'yes' && YES_RE.test(t)) s = 90;
      else if (v === 'no' && NO_RE.test(t)) s = 90;
      else if (DECLINE_RE.test(v) && DECLINE_RE.test(t)) s = 90;
      else if (phoneCode && new RegExp('\\' + phoneCode + '(?!\\d)').test(o.text)) s = 88;
      else if (isNum !== null && (s = numberRangeScore(isNum, String(o.text).toLowerCase()))) { /* s set */ }
      else if (vAlias && vAlias.some((a) => a.length > 2 && new RegExp('\\b' + a + '\\b').test(t))) s = 75;
      else if (t.startsWith(v + ' ') || t.startsWith(v + ',') || v.startsWith(t + ' ')) s = 70;
      else if (v.length > 2 && new RegExp('\\b' + esc(v) + '\\b').test(t)) s = 60 - Math.min(t.length / 20, 10);
      else if (t.length > 3 && new RegExp('\\b' + esc(t) + '\\b').test(v)) s = 55;
      if (s && (!best || s > best.score)) best = { option: o, score: s };
    }
    return best && best.score >= 50 ? best : null;
  }

  function setNativeValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, value);
    // React tracks the last value it saw; resetting the tracker makes it see a change.
    if (el._valueTracker) el._valueTracker.setValue('');
    setter.call(el, value);
  }

  function fire(el, type, opts) {
    const Ev = type.startsWith('key') ? KeyboardEvent : type.startsWith('mouse') || type === 'click' ? MouseEvent
      : type.startsWith('pointer') ? (root.PointerEvent || MouseEvent) : type === 'input' ? InputEvent : Event;
    el.dispatchEvent(new Ev(type, Object.assign({ bubbles: true, cancelable: true, composed: true }, opts || {})));
  }

  function realClick(el) {
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) fire(el, t, { button: 0 });
    el.click();
  }

  function formatFor(el, value) {
    const type = (el.type || '').toLowerCase();
    if (type === 'number') {
      const m = String(value).match(/-?\d+(\.\d+)?/);
      return m ? m[0] : '';
    }
    if (type === 'date') {
      const m = String(value).match(/(\d{4})-(\d{2})-(\d{2})/);
      return m ? m[0] : '';
    }
    if (type === 'tel') return String(value);
    const max = el.maxLength;
    if (max && max > 0 && String(value).length > max) return String(value).slice(0, max);
    return String(value);
  }

  function fillText(el, value) {
    el.focus({ preventScroll: true });
    if (el.isContentEditable) {
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, value);
    } else {
      setNativeValue(el, formatFor(el, value));
      fire(el, 'input', { inputType: 'insertText', data: value });
      fire(el, 'change');
    }
    fire(el, 'blur');
    el.blur();
    return true;
  }

  function fillSelect(c, value) {
    const hit = matchOption(c.options, value);
    if (!hit) return false;
    const el = c.el;
    el.focus({ preventScroll: true });
    setNativeValue(el, hit.option.value);
    hit.option.el.selected = true;
    fire(el, 'input');
    fire(el, 'change');
    fire(el, 'blur');
    return true;
  }

  function fillChoice(c, value) {
    const hit = matchOption(c.options, value);
    if (!hit) return false;
    const target = hit.option.el;
    if (target.checked || target.getAttribute('aria-pressed') === 'true') return true;
    realClick(target);
    if (c.kind === 'radio' && !target.checked) { target.checked = true; fire(target, 'change'); }
    return true;
  }

  function fillCheckbox(c, value) {
    const want = /^(yes|true|1)$/i.test(String(value).trim());
    if (want && !c.el.checked) realClick(c.el);
    return want;
  }

  /** The open Ant Design / rc-select popup for this input, if any. */
  function antDropdown(near) {
    if (!near || !near.closest('.ant-select, .rc-select')) return null;
    const id = near.getAttribute('aria-controls') || near.getAttribute('aria-owns');
    const list = id && document.getElementById(id);
    const pop = list && list.closest('.ant-select-dropdown, .rc-select-dropdown');
    if (pop && !/-hidden\b/.test(pop.className)) return pop;
    return null;
  }

  function visibleOptions(near) {
    // Ant's role=option list (#id_list) is an off-screen a11y copy holding only
    // the active option; the real, clickable rows are .ant-select-item-option.
    const pop = antDropdown(near);
    if (pop) {
      return Array.from(pop.querySelectorAll('.ant-select-item-option, .rc-select-item-option'))
        .filter((o) => !/-option-disabled\b/.test(o.className) && o.getAttribute('aria-disabled') !== 'true')
        .map((o) => ({ text: (o.getAttribute('title') || o.textContent || '').trim(), value: '', el: o }));
    }
    let scope = document;
    const id = near && (near.getAttribute('aria-controls') || near.getAttribute('aria-owns'));
    if (id && document.getElementById(id)) scope = document.getElementById(id);
    return Array.from(scope.querySelectorAll('[role="option"], [data-automation-id="promptOption"], li[class*="option"]'))
      .filter((o) => JA.detect.isVisible(o) && o.getAttribute('aria-disabled') !== 'true' && !/\bant-select-item-option-disabled\b/.test(o.className))
      .map((o) => ({ text: (o.getAttribute('aria-label') || o.getAttribute('title') || o.textContent || '').trim(), value: '', el: o }));
  }

  /** Long Ant lists are virtual: only ~10 rows exist at a time. Scroll to find a match. */
  async function scrollFind(near, value) {
    const pop = antDropdown(near);
    const holder = pop && pop.querySelector('.rc-virtual-list-holder');
    if (!holder) return null;
    holder.scrollTop = 0;
    for (let i = 0; i < 80; i++) {
      await sleep(60);
      const hit = matchOption(visibleOptions(near), value);
      if (hit) return hit;
      const before = holder.scrollTop;
      holder.scrollTop = before + Math.max(holder.clientHeight - 32, 64);
      holder.dispatchEvent(new Event('scroll'));
      if (holder.scrollTop === before) break;
    }
    return null;
  }

  async function waitOptions(near, ms = 1800) {
    const end = Date.now() + ms;
    let opts = [];
    while (Date.now() < end) {
      opts = visibleOptions(near);
      if (opts.length) {
        await sleep(150); // let async lists settle
        return visibleOptions(near);
      }
      await sleep(100);
    }
    return opts;
  }

  function closeMenus(el) {
    fire(el || document.activeElement || document.body, 'keydown', { key: 'Escape', code: 'Escape', keyCode: 27 });
  }

  /** A dropdown that only accepts one of its options (not a free-text autocomplete). */
  function isStrictList(el) {
    return !!(el.closest('.ant-select, .rc-select') || el.readOnly || el.getAttribute('aria-haspopup') === 'listbox');
  }

  function typeQuery(el, q) {
    setNativeValue(el, q);
    fire(el, 'input', { inputType: q ? 'insertText' : 'deleteContentBackward', data: q || null });
    if (q) {
      fire(el, 'keydown', { key: q.slice(-1) });
      fire(el, 'keyup', { key: q.slice(-1) });
    }
  }

  async function pick(option) {
    // rc-select picks on click; others listen to mousedown/mouseup.
    realClick(option.el);
    await sleep(120);
    return true;
  }

  async function fillCombobox(c, value, key) {
    const el = c.el;
    const strict = isStrictList(el);
    const canType = el.tagName === 'INPUT' && !el.readOnly;
    el.focus({ preventScroll: true });
    realClick(el);
    const queries = [value];
    if (value.includes(',')) queries.push(value.split(',')[0].trim());
    // "Türkiye" vs a list that says "Turkey": also search the other names.
    if (strict) for (const a of aliasOf.get(norm(value)) || []) if (a.length > 3 && !queries.some((q) => norm(q) === a)) queries.push(a);
    for (const q of canType ? queries : [value]) {
      if (canType) typeQuery(el, q);
      const opts = await waitOptions(el, canType ? 1200 : 1800);
      if (!opts.length) {
        // Plain autocomplete without a list (or slow API): keep the typed text.
        if (canType && !strict && q === queries[queries.length - 1]) { fire(el, 'change'); return true; }
        continue;
      }
      let hit = matchOption(opts, value) || matchOption(opts, q);
      if (!hit && (key === 'location' || key === 'city') && opts.length) hit = { option: opts[0], score: 50 };
      if (hit) return pick(hit.option);
      if (!canType) break;
    }
    if (strict && canType) {
      // The site's search may not ignore accents ("Izmir" vs "İzmir"): clear it
      // and look through the whole list, which matchOption compares loosely.
      typeQuery(el, '');
      const hit = matchOption(await waitOptions(el, 1200), value) || await scrollFind(el, value);
      if (hit) return pick(hit.option);
    } else if (strict && antDropdown(el)) {
      const hit = await scrollFind(el, value);
      if (hit) return pick(hit.option);
    }
    if (canType) typeQuery(el, '');
    closeMenus(el);
    return false;
  }

  async function fillListButton(c, value) {
    realClick(c.el);
    const opts = await waitOptions(c.el, 1500);
    const hit = matchOption(opts, value);
    if (hit) {
      realClick(hit.option.el);
      await sleep(150);
      return true;
    }
    closeMenus(c.el);
    return false;
  }

  function isEmpty(c) {
    const el = c.el;
    switch (c.kind) {
      case 'text': case 'textarea':
        return el.isContentEditable ? !el.textContent.trim() : !String(el.value || '').trim();
      case 'combobox': {
        const ant = el.closest('.ant-select');
        if (ant) return !ant.querySelector('.ant-select-selection-item');
        if (String(el.value || '').trim()) return false;
        const box = el.closest('[class*="container"], [class*="select"], [role="combobox"]') || el.parentElement;
        return !(box && box.querySelector('[class*="singleValue"], [class*="single-value"], [class*="multiValue"], [class*="selected-value"]'));
      }
      case 'select': {
        const o = el.options[el.selectedIndex];
        if (!o || !o.value || PLACEHOLDER_OPT.test(o.text)) return true;
        // A first option like "Decline to self-identify" preselected by the
        // site is a default, not an answer the user gave.
        return el.selectedIndex === 0 && !o.defaultSelected && DECLINE_RE.test(norm(o.text));
      }
      case 'radio': return !c.els.some((r) => r.checked);
      case 'buttons': return !c.els.some((b) => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-checked') === 'true' || /\b(selected|active|checked)\b/i.test(b.className));
      case 'checkbox': return !el.checked;
      case 'listbutton': return PLACEHOLDER_OPT.test((el.textContent || '').trim());
      default: return true;
    }
  }

  async function fillControl(c, value, key) {
    switch (c.kind) {
      case 'text': case 'textarea': return fillText(c.el, value);
      case 'select': return fillSelect(c, value);
      case 'radio': case 'buttons': return fillChoice(c, value);
      case 'checkbox': return fillCheckbox(c, value);
      case 'combobox': return fillCombobox(c, value, key);
      case 'listbutton': return fillListButton(c, value);
      default: return false;
    }
  }

  /** Insert text at the caret of the focused field (context menu / shortcuts). */
  function insertAtCaret(el, text, replaceBefore = 0) {
    if (!el) return false;
    if (el.isContentEditable) {
      el.focus();
      const sel = getSelection();
      if (replaceBefore && sel.rangeCount) {
        for (let i = 0; i < replaceBefore; i++) sel.modify('extend', 'backward', 'character');
      }
      document.execCommand('insertText', false, text);
      return true;
    }
    if (!('value' in el) || typeof el.selectionStart !== 'number') {
      return fillText(el, (el.value || '') + text);
    }
    const start = el.selectionStart - replaceBefore;
    const end = el.selectionEnd;
    const next = el.value.slice(0, start) + text + el.value.slice(end);
    setNativeValue(el, next);
    el.setSelectionRange(start + text.length, start + text.length);
    fire(el, 'input', { inputType: 'insertText', data: text });
    fire(el, 'change');
    return true;
  }

  JA.fill = { fillControl, isEmpty, matchOption, insertAtCaret, setNativeValue, fire };
})(globalThis);
