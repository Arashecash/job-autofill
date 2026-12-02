/* Thin wrapper around chrome.storage.local with defaults filled in. */
(function (root) {
  'use strict';
  const JA = root.JA;

  async function load() {
    const s = await chrome.storage.local.get(['profile', 'snippets', 'settings']);
    return {
      profile: Object.assign({}, JA.DEFAULT_PROFILE, s.profile || {}),
      snippets: Array.isArray(s.snippets) ? s.snippets : JA.DEFAULT_SNIPPETS.slice(),
      settings: Object.assign({}, JA.DEFAULT_SETTINGS, s.settings || {}),
    };
  }

  async function save(partial) {
    await chrome.storage.local.set(partial);
  }

  JA.storage = { load, save };
})(globalThis);
