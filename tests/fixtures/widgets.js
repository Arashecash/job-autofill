// Tiny stand-ins for the custom dropdowns used by Greenhouse/Workday (role=combobox / listbox).
document.querySelectorAll('[data-combo]').forEach((input) => {
  const items = input.dataset.combo.split('|');
  const list = document.getElementById(input.getAttribute('aria-controls'));
  input.addEventListener('input', () => {
    const q = input.value.toLowerCase();
    list.innerHTML = '';
    if (!q) { list.hidden = true; return; }
    setTimeout(() => {
      for (const it of items.filter((x) => x.toLowerCase().includes(q))) {
        const li = document.createElement('li');
        li.setAttribute('role', 'option');
        li.textContent = it;
        li.addEventListener('click', () => { input.value = it; input.dataset.chosen = it; list.hidden = true; });
        list.append(li);
      }
      list.hidden = false;
    }, 200);
  });
});
document.querySelectorAll('[data-listbutton]').forEach((btn) => {
  const items = btn.dataset.listbutton.split('|');
  const list = document.getElementById(btn.getAttribute('aria-controls'));
  btn.addEventListener('click', () => {
    list.innerHTML = '';
    for (const it of items) {
      const li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.textContent = it;
      li.addEventListener('click', () => { btn.textContent = it; btn.dataset.chosen = it; list.hidden = true; });
      list.append(li);
    }
    list.hidden = false;
  });
});
document.querySelectorAll('[data-yesno]').forEach((wrap) => {
  wrap.querySelectorAll('button').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault();
    wrap.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    b.setAttribute('aria-pressed', 'true');
    wrap.dataset.chosen = b.textContent.trim();
  }));
});
