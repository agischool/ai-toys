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
  // 以构建时生成的相对链接为准，本机记录只提供经过校验的拍号与模式。
  const rows = [...document.querySelectorAll('.reading-list [data-total]')];
  const panel = document.querySelector('.log-panel');
  const filters = [...document.querySelectorAll('[data-filter]')];
  let selected = 'all';
  let refreshSearch = () => {};
  function select(value) {
    selected = value;
    for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.filter === value));
    refreshSearch();
  }
  function refreshLog(log) {
    let latest = null, correct = 0, retry = 0;
    const segments = [];
    for (const row of rows) {
      const id = row.dataset.number;
      const position = log.position(id, Number(row.dataset.total));
      const result = log.result(id);
      const title = row.querySelector('.reading-title');
      const resume = row.querySelector('.resume-link');
      const quiz = row.querySelector('.practice-link');
      resume.hidden = !position;
      row.dataset.reading = String(!!position && position.beat < Number(row.dataset.total));
      if (position) {
        resume.href = title.href + '?' + position.mode + '#b' + position.beat;
        resume.textContent = row.dataset.reading === 'true' ? '续读 ' + position.beat + '/' + row.dataset.total : '已到篇末';
        resume.setAttribute('aria-label', '第 ' + id + ' 篇，' + resume.textContent);
        if (!latest || position.time > latest.time) latest = { ...position, title: title.textContent, url: resume.href };
      }
      row.dataset.result = result || 'new';
      quiz.textContent = result === 'correct' ? '✓ 已答对' : result === 'retry' ? '再试一次' : '练习';
      quiz.setAttribute('aria-label', '第 ' + id + ' 篇随堂练习，' + quiz.textContent);
      if (result === 'correct') correct++;
      if (result === 'retry') retry++;
      const segment = document.createElement('i');
      segment.dataset.result = row.dataset.result;
      segments.push(segment);
    }
    if (!panel) return;
    panel.hidden = !latest && !correct && !retry;
    if (panel.hidden) select('all');
    const last = panel.querySelector('.log-resume');
    last.hidden = !latest;
    if (latest) {
      last.querySelector('h3').textContent = latest.title.slice(0, 2) + '　' + latest.title.slice(2);
      const jump = last.querySelector('a');
      jump.href = latest.url;
      jump.textContent = '继续' + (latest.mode === 'read' ? '读全文' : '看分镜') + ' · 第 ' + latest.beat + ' 拍';
    }
    panel.querySelector('#practice-count').textContent = '答对 ' + correct + ' / ' + rows.length + '　待复习 ' + retry;
    panel.querySelector('.log-track').replaceChildren(...segments);
    refreshSearch();
  }
  if (rows.length && typeof createReadingLog === 'function') {
    const log = createReadingLog(() => window.localStorage);
    const refresh = () => refreshLog(log);
    filters.forEach(button => button.addEventListener('click', () => select(button.dataset.filter)));
    panel?.querySelector('#log-reset').addEventListener('click', () => {
      if (!window.confirm('清除这个浏览器中全部 24 篇的阅读位置和练习记录？此操作无法撤销。')) return;
      panel.querySelector('#log-error').hidden = log.clear(rows.map(row => row.dataset.number));
      refresh();
      if (panel.hidden) document.querySelector('[data-search]').focus();
    });
    window.addEventListener('pageshow', refresh);
    window.addEventListener('storage', event => {
      if (!event.key || event.key.startsWith(log.prefix)) refresh();
    });
    refresh();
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
      const eligible = entry => selected === 'all' || (selected === 'reading'
        ? entry.node.dataset.reading === 'true' : entry.node.dataset.result === selected);
      const useSummary = !entries.some(entry => eligible(entry) && matches(entry, false));
      let visible = 0;
      for (const entry of entries) {
        entry.node.hidden = !eligible(entry) || !matches(entry, useSummary);
        if (!entry.node.hidden) visible++;
      }
      for (const unit of units) unit.hidden = !unit.querySelector('[data-entry]:not([hidden])');
      document.body.classList.toggle('filtering', !!terms.length || selected !== 'all');
      count.textContent = `${visible} / ${entries.length} ${search.dataset.countUnit}`;
      empty.hidden = visible !== 0;
      if (!visible && panel) {
        empty.firstChild.textContent = terms.length ? '没有匹配的内容。' : '这个分组暂时没有文章。';
        empty.querySelector('button').textContent = '清空搜索和筛选';
      }
    }
    function clear() {
      search.value = '';
      select('all');
    }
    refreshSearch = filter;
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
