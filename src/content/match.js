/*
 * Decides which profile value belongs in each control.
 *
 * 1. Score every field definition against the control's texts. Strong
 *    patterns beat weak ones, labels beat name/id attributes, and on a tie the
 *    longer (more specific) phrase wins: "Street address" -> address line 1,
 *    not street.
 * 2. Resolve by context, looking at the other fields in the same form:
 *    - a bare "Name" next to a "Surname" field is the first name;
 *    - a phone field next to a country-code picker gets the national number;
 *    - "Street" gets just the street when there is a separate house-number
 *      field, otherwise street + number;
 *    - a lone "Address" with no City/ZIP fields gets the whole address.
 */
(function (root) {
  'use strict';
  const JA = root.JA;

  const SOURCE_WEIGHT = { label: 1, aria: 1, context: 0.9, placeholder: 0.75, attr: 0.7, describedBy: 0.3 };
  const THRESHOLD = 0.4;
  const GENERIC_AC = new Set(['url']);
  const YESNO_KEYS = new Set(JA.FIELDS.filter((f) => f.options && f.options.join() === ',yes,no').map((f) => f.key));

  function scoreField(c, f) {
    let best = 0;
    let bestLen = 0;
    let strong = false;
    let sources = 0;
    // autocomplete is reliable, except generic tokens like "url" that sites
    // put on every link field (LinkedIn, GitHub...): those only break ties.
    if (f.ac && c.ac.some((t) => f.ac.includes(t))) {
      const generic = c.ac.every((t) => GENERIC_AC.has(t));
      best = generic ? 0.5 : 3; strong = !generic; sources++;
    }
    for (const [src, w] of Object.entries(SOURCE_WEIGHT)) {
      const t = c.norm[src];
      if (!t) continue;
      // Long free-text blobs (help text) are weaker evidence.
      const lenPenalty = t.length > 160 ? 0.8 : 1;
      let m = f.re && t.match(f.re);
      let s = 0;
      if (m) s = w * lenPenalty;
      else if (f.weak && (m = t.match(f.weak))) s = w * 0.45 * lenPenalty;
      if (!s) continue;
      if (f.not && f.not.test(t)) continue;
      sources++;
      const isStrong = !!(f.re && t.match(f.re));
      if (s > best || (s === best && m[0].length > bestLen)) {
        best = s; bestLen = m[0].length; strong = strong || isStrong;
      }
    }
    if (!best) return null;
    return { key: f.key, score: best + Math.min(sources - 1, 2) * 0.1 + bestLen * 0.002, strong };
  }

  function bestField(c) {
    const kindOk = (f) => {
      if (c.kind === 'checkbox') return YESNO_KEYS.has(f.key);
      return true;
    };
    let best = null;
    for (const f of JA.FIELDS) {
      if (!f.re && !f.weak && !f.ac) continue;
      if (!kindOk(f)) continue;
      const s = scoreField(c, f);
      if (s && (!best || s.score > best.score)) best = s;
    }
    return best && best.score >= THRESHOLD ? best : null;
  }

  /** Snippet whose keywords appear in the control's question text. */
  function snippetFor(c, snippets) {
    const q = [c.norm.label, c.norm.aria, c.norm.context, c.norm.placeholder].join(' ');
    if (!q.trim()) return null;
    let best = null;
    for (const s of snippets || []) {
      if (!s.text || !s.keywords) continue;
      for (const kw of s.keywords.split(',').map((k) => JA.detect.norm(k)).filter(Boolean)) {
        if (q.includes(kw) && (!best || kw.length > best.len)) best = { snippet: s, len: kw.length };
      }
    }
    return best && best.snippet;
  }

  function hasPhoneWidget(el) {
    if (el.closest('.iti, .intl-tel-input, .react-tel-input, [class*="PhoneInput"], [class*="phone-input"], [data-automation-id*="phone"]')) {
      const wrap = el.closest('.iti, .intl-tel-input, .react-tel-input, [class*="PhoneInput"], [class*="phone-input"]') || el.parentElement;
      if (wrap && wrap.querySelector('select, [role="combobox"], button, [class*="flag"], [class*="country"]')) return true;
    }
    const p = el.parentElement;
    return !!(p && p.querySelector('select') && p.querySelectorAll('input:not([type=hidden])').length === 1);
  }

  /**
   * Returns [{control, key, value, source}] for every control we can fill,
   * plus the list of controls left over.
   */
  function plan(controls, profile, snippets) {
    const d = JA.derive(profile);
    const matched = controls.map((c) => ({ c, m: bestField(c) }));
    const keysByScope = new Map();
    for (const { c, m } of matched) {
      if (!m) continue;
      if (!keysByScope.has(c.scope)) keysByScope.set(c.scope, new Set());
      keysByScope.get(c.scope).add(m.key);
    }
    const out = [];
    const rest = [];
    for (const { c, m } of matched) {
      const isFreeText = c.kind === 'textarea' || (c.kind === 'text' && (c.texts.label || c.texts.context || '').length > 60);
      const snip = (isFreeText || !m) && (c.kind === 'textarea' || c.kind === 'text') ? snippetFor(c, snippets) : null;
      if (snip) {
        out.push({ control: c, key: 'snippet:' + snip.title, value: JA.render(snip.text, profile), source: 'snippet' });
        continue;
      }
      if (!m) { rest.push(c); continue; }
      const has = keysByScope.get(c.scope) || new Set();
      let key = m.key;
      let valueKey = key;
      if (key === 'fullName' && !m.strong) {
        if (has.has('lastName') && !has.has('firstName')) valueKey = key = 'firstName';
        else if (has.has('firstName') && !has.has('lastName')) { valueKey = key = 'lastName'; }
        else if (has.has('firstName') && has.has('lastName')) { rest.push(c); continue; } // some other "name"
      }
      if (key === 'phone' && (has.has('phoneCountryCode') || hasPhoneWidget(c.el))) valueKey = 'phoneNational';
      if (key === 'street') valueKey = has.has('houseNumber') ? 'streetOnly' : 'addressLine1';
      if (key === 'addressLine1' && !m.strong && !has.has('city') && !has.has('postalCode')) valueKey = 'fullAddress';
      if (key === 'addressLine1' && m.strong && !has.has('city') && !has.has('postalCode') && c.kind === 'textarea') valueKey = 'fullAddress';
      if (key === 'location' && c.kind === 'combobox' && !profile.location) valueKey = 'location';
      const value = d[valueKey];
      if (value == null || String(value).trim() === '') { rest.push(Object.assign(c, { knownKey: key })); continue; }
      out.push({ control: c, key, value: String(value), source: 'profile' });
    }
    return { fills: out, rest };
  }

  JA.match = { plan, bestField, YESNO_KEYS };
})(globalThis);
