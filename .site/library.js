(() => {
  // Keep direct links and selectable text usable on file:// and without scripts.
  document.querySelectorAll('[data-copy]').forEach(button => {
    button.hidden = false;
    button.addEventListener('click', async () => {
      const field = document.getElementById(button.dataset.copy);
      const status = document.getElementById(button.dataset.status);
      let copied = false;
      if (navigator.clipboard && window.isSecureContext) {
        try { await navigator.clipboard.writeText(field.value); copied = true; } catch (_) { /* Try local-file fallback. */ }
      }
      if (!copied) {
        field.focus(); field.select(); field.setSelectionRange(0, field.value.length);
        try { copied = document.execCommand('copy'); } catch (_) { /* Keep text selected. */ }
      }
      status.textContent = copied ? '已复制，可直接粘贴。' : '文本已选中，请长按复制，或按 ⌘C / Ctrl+C。';
      if (copied) button.focus();
    });
  });

  if (typeof HTMLDialogElement !== 'undefined' && HTMLDialogElement.prototype.showModal) {
    document.querySelectorAll('.practice-link').forEach(link => { link.hidden = false; });
  }
  const search = document.querySelector('[data-search]');
  if (search) {
    const count = document.getElementById('result-count');
    const empty = document.getElementById('empty-state');
    const units = document.querySelectorAll('[data-unit]');
    const normalize = s => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu, '');
    const entries = [...document.querySelectorAll('[data-entry]')].map(node => ({
      node, title: normalize(node.dataset.entry), summary: normalize(node.dataset.summary)
    }));
    function filter() {
      const terms = search.value.trim().split(/\s+/).map(normalize).filter(Boolean);
      const matches = (entry, includeSummary) => terms.every(term => {
        const number = term.match(/^(?:第)?(\d{1,2})(?:篇|期)?$/);
        if (number) return Number(number[1]) === Number(entry.node.dataset.number);
        return entry.title.includes(term) || (includeSummary && entry.summary.includes(term));
      });
      // 优先命中标题和系列名，搜不到时再查摘要中的术语（例如“卷积”）。
      const useSummary = !entries.some(entry => matches(entry, false));
      let visible = 0;
      for (const entry of entries) {
        entry.node.hidden = !matches(entry, useSummary);
        if (!entry.node.hidden) visible++;
      }
      for (const unit of units) unit.hidden = !unit.querySelector('[data-entry]:not([hidden])');
      document.body.classList.toggle('filtering', !!terms.length);
      count.textContent = `${visible} / ${entries.length} ${search.dataset.countUnit}`;
      empty.hidden = visible !== 0;
    }
    function clear() {
      search.value = '';
      filter();
    }
    search.closest('.toolbar').hidden = false;
    search.addEventListener('input', filter);
    window.addEventListener('pageshow', filter);
    document.querySelector('[data-clear]').addEventListener('click', () => {
      clear();
      search.focus();
    });
    document.querySelectorAll('.unit-nav a').forEach(link => link.addEventListener('click', clear));
  }

  const viewer = document.querySelector('.viewer');
  if (!viewer?.showModal) return;
  const frame = viewer.querySelector('.viewer-image');
  const title = viewer.querySelector('#viewer-title');
  const source = viewer.querySelector('a');
  const buttons = viewer.querySelectorAll('[data-step]');
  let group, index;
  function show(n) {
    if (n < 0 || n >= group.length) return;
    index = n;
    const link = group[index];
    const image = link.querySelector('img').cloneNode();
    image.loading = 'eager';
    frame.replaceChildren(image);
    source.href = link.href;
    const label = link.parentElement.querySelector('figcaption span').textContent;
    title.textContent = `${label}（${n + 1} / ${group.length}）`;
    // Keep focus on the same control when reaching either end of the gallery.
    for (const button of buttons) {
      const next = n + Number(button.dataset.step);
      button.setAttribute('aria-disabled', String(next < 0 || next >= group.length));
    }
  }
  document.querySelectorAll('.gallery, .covers').forEach(container => {
    const links = [...container.querySelectorAll('.figure > a')];
    links.forEach((link, n) => {
      link.setAttribute('aria-haspopup', 'dialog');
      link.addEventListener('click', event => {
        if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        group = links;
        show(n);
        viewer.showModal();
      });
    });
  });
  for (const button of buttons) button.addEventListener('click', () => show(index + Number(button.dataset.step)));
  viewer.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      show(index + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  viewer.addEventListener('close', () => frame.replaceChildren());
})();
