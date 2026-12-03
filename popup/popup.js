(async function () {
  'use strict';
  const JA = globalThis.JA;
  const $ = (id) => document.getElementById(id);
  const { settings } = await JA.storage.load();

  for (const k of ['useAI', 'draftFreeText', 'overwrite']) {
    $(k).checked = !!settings[k];
    $(k).addEventListener('change', async () => {
      const cur = (await JA.storage.load()).settings;
      cur[k] = $(k).checked;
      await JA.storage.save({ settings: cur });
      refreshNote(cur);
    });
  }
  function refreshNote(s) {
    $('aiNote').hidden = !(s.useAI && !s.apiKey);
    $('draftFreeText').disabled = !s.useAI;
  }
  refreshNote(settings);

  chrome.commands.getAll((cmds) => {
    const c = cmds.find((x) => x.name === 'fill-form');
    $('shortcut').textContent = (c && c.shortcut) || 'not set';
  });

  $('fill').addEventListener('click', async () => {
    $('fill').disabled = true;
    $('fill').textContent = 'Filling…';
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const r = await chrome.runtime.sendMessage({ type: 'fill', tabId: tab.id });
    $('fill').disabled = false;
    $('fill').textContent = 'Fill this form';
    const box = $('result');
    box.hidden = false;
    box.classList.toggle('err', !!(r && r.error));
    if (!r || r.error) { box.textContent = (r && r.error) || 'Something went wrong.'; return; }
    if (!r.controls) { box.textContent = 'No form fields found on this page.'; return; }
    const parts = [`Filled ${r.filled + r.ai} field(s).`];
    if (r.ai) parts.push(`${r.ai} by Claude (purple), please review.`);
    if (r.review) parts.push(`${r.review} required field(s) need you (yellow).`);
    if (r.aiError) parts.push(`AI error: ${r.aiError}`);
    box.textContent = parts.join(' ');
  });
  $('track').addEventListener('click', async () => {
    const cur = (await JA.storage.load()).settings;
    if (!cur.trackerUrl) { chrome.runtime.openOptionsPage(); return; }
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.runtime.sendMessage({ type: 'tracker-open', tabId: tab.id });
    window.close();
  });
  $('clear').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'clear' }));
  $('options').addEventListener('click', () => chrome.runtime.openOptionsPage());
})();
