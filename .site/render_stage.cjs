/* 生成连载文章的互动版（互动版.html）。
 * 输入：正文.md（文字的唯一来源）+ 分镜.json（每一拍取几句、用哪个场景和镜头）+ stage/scenes/NN.cjs（画面）。
 * 只有文件夹里有 分镜.json 的文章才会生成。文字一句不多、一句不少地落进各拍，对不上就构建失败。
 * 用法：node .site/render_stage.cjs [文章文件夹]   省略参数时处理全部有分镜的文章。 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const MarkdownIt = require('./vendor/markdown-it.cjs');
const { splitSentences, splitCitation, splitTitle } = require('./stage/text.cjs');
const { esc } = require('./stage/art.cjs');

const root = path.resolve(__dirname, '..');
const base = path.join(root, '青少年AI科普连载');
const units = require('./serial_units.json');
const { practice } = require('./stage/practice.cjs');
const questions = require('./practice.json');

/* ---------------- 正文 → 文字单元 ---------------- */

/* 单元类型：h1 标题 / h2 小节标题 / p 正文句 / cap 图说句。图片行与「资料来源」不进分镜。 */
/* 字幕消费可见文字；链接目标保留在全文，场景也可提供独立入口。
 * 用 Markdown 解析器识别链接及行内代码，避免 URL 标点参与中文切句。
 * 其余富文本仍显式拒绝，防止悄悄遗漏格式承载的内容。 */
const inlineMd = new MarkdownIt({ html: false, linkify: false, typographer: false });
function inlineText(line, file) {
  if (!/[*_`]|\]\(/.test(line)) return line;
  const tokens = inlineMd.parseInline(line, {})[0].children || [];
  if (tokens.some(t => !['text', 'code_inline', 'link_open', 'link_close'].includes(t.type)) ||
      tokens.some(t => t.type === 'text' && t.content.includes(']('))) {
    throw new Error(file + ': 互动版暂不支持这行里的 Markdown 标记：' + line.slice(0, 30));
  }
  return tokens.filter(t => t.type === 'text' || t.type === 'code_inline').map(t => t.content).join('');
}

function parseUnits(source, file, sourceLines = []) {
  const body = source.split(/^## 资料来源\s*$/m)[0];
  const out = [];
  for (const [lineIndex, raw] of body.split('\n').entries()) {
    // 引用提示进入字幕时保留文字，去掉 Markdown 的单层引用标记。
    const line = raw.trim().replace(/^>\s?/, '');
    if (!line || /^!\[/.test(line)) continue;
    let m;
    if ((m = line.match(/^# (.+)$/))) out.push({ type: 'h1', text: m[1] });
    else if ((m = line.match(/^## (.+)$/))) out.push({ type: 'h2', text: m[1] });
    else if ((m = line.match(/^\*([^*]+)\*$/))) splitSentences(m[1]).forEach(s => out.push({ type: 'cap', text: s }));
    else {
      splitSentences(inlineText(line, file)).forEach(s => out.push({ type: 'p', text: s }));
    }
    while (sourceLines.length < out.length) sourceLines.push(lineIndex);
  }
  return out;
}

/* 脚注编号着色；图说开头的「图1」加粗。 */
function unitHtml(u, secNum) {
  const { body, cite } = splitCitation(u.text);
  let h = esc(body);
  if (u.type === 'cap') h = h.replace(/^(图\d+)\s+/, '<b class="fig">$1</b> ');
  if (u.type === 'h2') h = `<b class="no">${secNum}</b><span>${h}</span>`;
  if (cite) h += `<span class="cite">${esc(cite)}</span>`;
  return h;
}

/* ---------------- 分镜 → 拍 ---------------- */

function assemble(allUnits, board, file) {
  /* 小节：第 0 节是第一个 h2 之前的导读，之后每个 h2 一节。 */
  const secOf = [];
  const sections = [{ num: 0, label: '导读', mark: '导', first: -1 }];
  allUnits.forEach(u => {
    if (u.type === 'h2') sections.push({ num: sections.length, label: u.text, first: -1 });
    secOf.push(sections.length - 1);
  });
  const sectionCount = sections.length - 1;

  let cursor = 0;
  const beatsOut = [];
  const beats = board.beats.map((b, i) => {
    const take = b.take == null ? 1 : b.take;
    if (!Number.isInteger(take) || take < 0) throw new Error(`${file} 分镜第 ${i + 1} 拍：take 必须是非负整数`);
    const taken = allUnits.slice(cursor, cursor + take);
    const where = `${file} 分镜第 ${i + 1} 拍`;
    if (take > 0 && taken.length !== take) throw new Error(`${where}：正文只剩 ${taken.length} 句，要取 ${take} 句`);
    if (take > 0 && (typeof b.from !== 'string' || !b.from)) throw new Error(`${where}：缺少 from 句首校验`);
    if (take > 0 && !taken[0].text.startsWith(b.from)) {
      throw new Error(`${where}：应从「${b.from}」开始，实际是「${taken[0].text.slice(0, 16)}」`);
    }
    if (take > 1 && taken.some(u => /^h[12]$/.test(u.type))) throw new Error(`${where}：标题要单独成拍`);
    let section = take > 0 ? secOf[cursor] : (i ? beatsOut[i - 1].section : 0);
    if (b.refs) {
      if (take !== 0) throw new Error(`${where}：资料来源拍不消费正文单元`);
      let idx = sections.findIndex(s => s.mark === '源');
      if (idx < 0) { idx = sections.length; sections.push({ num: 0, mark: '源', label: '资料来源', first: -1 }); }
      section = idx;
    }
    cursor += take;
    const first = take > 0 ? taken[0] : { type: 'p' };
    const out = {
      scene: b.scene, step: b.step, cam: b.cam,
      html: taken.map(u => unitHtml(u, section)).join(''),
      kind: first.type === 'h1' ? 'title' : first.type === 'h2' ? 'h2' : first.type === 'cap' ? 'caption' : 'text',
      chars: taken.reduce((n, u) => n + u.text.replace(/\s/g, '').length, 0),
      section
    };
    if (b.quiet) out.quiet = true;
    if (b.focus) out.focus = b.focus;
    if (b.solo) out.solo = true;
    if (b.reveal) out.reveal = true;
    beatsOut.push(out);
    return out;
  });
  beats.forEach((b, i) => { if (sections[b.section].first < 0) sections[b.section].first = i; });
  if (board.complete) {
    if (cursor !== allUnits.length) throw new Error(`${file}：分镜声明已完成，但正文还剩 ${allUnits.length - cursor} 句没有进任何一拍（下一句：${allUnits[cursor].text.slice(0, 16)}）`);
  }
  return { beats, sections: sections.filter(s => s.first >= 0), sectionCount, consumed: cursor, total: allUnits.length };
}

/* ---------------- 全文模式 ---------------- */

/* 全文页的类名（pic / figcap）要和分镜的字幕卡（.cap）、图说前缀（.fig）分开：
 * 同名会让全文页的图说被画成悬在页面底部的字幕卡。 */
/* 每拍首句所在的原文段落。多拍共用一个段落时，只在段首标出第一拍。
 * 纯画面沿用上一段，资料来源则有自己的标题。 */
function readingPositions(board, sourceLines) {
  const positions = new Map();
  let cursor = 0;
  board.beats.forEach((beat, index) => {
    const take = beat.take ?? 1;
    const line = sourceLines[cursor];
    if (take && !positions.has(line)) positions.set(line, index);
    cursor += take;
  });
  return positions;
}

function renderRead(source, title, dir, board, sourceLines) {
  const md = new MarkdownIt({ html: false, linkify: true, typographer: false });
  const positions = readingPositions(board, sourceLines);
  const marker = token => {
    const index = positions.get(token.map[0]);
    return index == null ? '' : ` data-beat="${index}"`;
  };
  // 文件名（如 adapters.py）不是省略协议的网址；显式 URL 和 Markdown 链接照常保留。
  md.linkify.set({ fuzzyLink: false });
  md.renderer.rules.paragraph_open = (tokens, i) => {
    const inline = tokens[i + 1];
    const kids = (inline && inline.children) || [];
    if (kids.some(t => t.type === 'image')) return '<p class="pic">';
    const caption = kids[0]?.type === 'em_open' && kids.at(-1)?.type === 'em_close';
    return `<p${caption ? ' class="figcap"' : ''}${marker(tokens[i])}>`;
  };
  md.renderer.rules.heading_open = (tokens, i) => `<${tokens[i].tag}${marker(tokens[i])}>`;
  md.renderer.rules.image = (tokens, i) => {
    const t = tokens[i];
    const src = decodeURIComponent(t.attrGet('src'));
    const file = path.resolve(dir, src);
    if (!file.startsWith(dir + path.sep)) throw new Error('文章配图超出本篇目录：' + src);
    // 在图片加载前预留空间，防止跳转到后半篇时正文被挤走。
    let size = '';
    if (/\.png$/i.test(src)) {
      const png = fs.readFileSync(file);
      size = ` width="${png.readUInt32BE(16)}" height="${png.readUInt32BE(20)}"`;
    }
    return `<img alt="${esc(t.content)}" src="${esc(encodeURI(src))}"${size} loading="lazy" decoding="async">`;
  };
  md.renderer.rules.em_open = (tokens, i, o, e, self) => (tokens[i - 1] && tokens[i - 1].type === 'inline') ? self.renderToken(tokens, i, o) : '<em>';
  const prevLink = md.renderer.rules.link_open || ((t, i, o, e, self) => self.renderToken(t, i, o));
  md.renderer.rules.link_open = (tokens, i, o, env, self) => {
    tokens[i].attrSet('rel', 'noopener noreferrer');
    return prevLink(tokens, i, o, env, self);
  };
  md.renderer.rules.text = (tokens, i) => esc(tokens[i].content).replace(/〔\d+(?:[,，、]\d+)*〕/g, x => `<span class="cite">${x}</span>`);
  let h = md.render(source);
  /* 标题按全角标点分成两段，各段不再断行（手机上不会把「什么」拆开）。 */
  const [t1, t2] = splitTitle(title);
  h = h.replace(/<h1[^>]*>[\s\S]*?<\/h1>/, `<h1 data-beat="0"><span class="tl">${esc(t1)}</span>${t2 ? ` <span class="tl">${esc(t2)}</span>` : ''}</h1>`);
  /* 「资料来源」之后的段落放进 .refs，字号小一档。 */
  const refs = board.beats.findIndex(b => b.refs);
  if (refs >= 0) h = h.replace(/<h2>资料来源<\/h2>([\s\S]*)$/, `<h2 data-beat="${refs}">资料来源</h2><div class="refs">$1</div>`);
  return h;
}

/* ---------------- 页面 ---------------- */

const ICON_UP = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 10.5 8 5.5l5 5"/></svg>';
const ICON_DOWN = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 5.5 8 10.5l5-5"/></svg>';
const ICON_LIST = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01"/></svg>';

const ICON_SITE = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M1 10Q10 -2 19 10Q10 22 1 10Z" stroke-width="1.8"/><circle cx="10" cy="10" r="3" fill="#137a7f" stroke="none"/></svg>';
const ICON_BOOK = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 5Q7 2 2 4V16Q7 14 10 17Q13 14 18 16V4Q13 2 10 5V17" stroke-width="1.7"/></svg>';
const ICON_NEXT = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h12m-5-5 5 5-5 5"/></svg>';

// 每次批量构建只扫描一次目录。下次调用重新读取，避免进程内复用过期稿件。
function readCatalog() {
  const articles = new Map();
  for (const name of fs.readdirSync(base).sort()) {
    if (!/^[0-9]{2}_/.test(name) || !fs.existsSync(path.join(base, name, '分镜.json'))) continue;
    const source = fs.readFileSync(path.join(base, name, '正文.md'), 'utf8');
    const title = source.match(/^# (.+)$/m)?.[1];
    if (!title) throw new Error(name + ' 缺少文章标题');
    articles.set(name, { source, title });
  }
  return articles;
}

function libraryNav(folder, catalogEntries) {
  const relative = file => path.relative(path.join(base, folder), file).split(path.sep).map(encodeURIComponent).join('/');
  const articles = Array.from(catalogEntries, ([name, { title }]) => ({
    name, title, href: relative(path.join(base, name, '互动版.html'))
  }));
  const groups = units.map(unit => {
    const list = articles.filter(a => +a.name.slice(0, 2) >= unit.from && +a.name.slice(0, 2) <= unit.to);
    const entries = list.map(({ name, title, href }) => {
      const current = name === folder ? ' aria-current="page"' : '';
      return `<li><a class="reader-article" href="${href}?stage"${current}>${esc(title)}${current ? ' <small>当前</small>' : ''}</a></li>`;
    });
    const open = list.some(a => a.name === folder) ? ' open' : '';
    return `<details${open}><summary>${esc(unit.name)} <small>${list.length} 篇</small></summary><ol>${entries.join('')}</ol></details>`;
  });
  const catalog = relative(path.join(root, 'library.html')) + '#interactive';
  const library = `<nav class="reader-library" aria-label="全部 ${articles.length} 篇"><h3 tabindex="-1" id="library-title">换篇阅读 <small>共 ${articles.length} 篇</small></h3>${groups.join('')}<a class="reader-catalog" href="${catalog}">搜索全部文章与发布素材</a></nav>`;
  const next = articles[articles.findIndex(a => a.name === folder) + 1];
  const nextLabel = next ? '下一篇' : '全部文章';
  const nextTitle = next ? esc(next.title) : '从五个主题中选择想读的文章';
  const onward = `<a class="pill onward" href="${next ? next.href + '?stage' : catalog}" title="${nextTitle}" aria-label="${nextLabel}，${nextTitle}" hidden>${nextLabel}${ICON_NEXT}</a>`;
  const readNext = `<a class="read-next" href="${next ? next.href + '?read' : catalog}"><small>${nextLabel}</small><strong>${nextTitle}</strong>${ICON_NEXT}</a>`;
  return { library, onward, readNext };
}

function page({ title, summary, sceneSvgs, data, read, unit, local, count, library, onward, readNext, siteHref }) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  /* 共用源码在构建时打包，file:// 不必再读取隐藏目录里的 CSS/JS。 */
  const css = fs.readFileSync(path.join(__dirname, 'stage/stage.css'), 'utf8');
  const js = fs.readFileSync(path.join(__dirname, 'stage/stage.js'), 'utf8');
  const pager = `第 ${local} 篇 / 共 ${count} 篇`;
  return `<!doctype html>
<html lang="zh-CN" data-mode="read">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#fffdf6">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(ICON_SITE.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" stroke="#203845" fill="none" '))}">
<title>${esc(title)} · 互动版 · 看得见的 AI</title>
<meta name="description" content="${esc(summary)}">
<style data-stage-source="stage.css">${css}</style>
<noscript><style>#readwrap [data-action] { display: none }</style></noscript>
<script>(function(){var q=new URLSearchParams(location.search),r=matchMedia('(prefers-reduced-motion: reduce)').matches;if(!(q.has('read')||(r&&!q.has('stage'))))document.documentElement.setAttribute('data-mode','stage')})()</script>
</head>
<body>
<a class="skip" href="?read" data-action="read">跳到全文</a>
<main id="stage" tabindex="-1" aria-label="${esc(title)}" data-orient="landscape">
${sceneSvgs}
<header class="hud">
<div class="hud-l">
<button class="pill" id="btn-toc" type="button" aria-haspopup="dialog" aria-controls="toc" aria-label="目录">${ICON_LIST}目录</button>
<span class="sec" id="sec"><span id="sec-num"></span><span id="sec-name"></span></span>
</div>
<div class="hud-r">
<a class="pill reader-site" href="${siteHref}" aria-label="全站总览" title="全站总览：互动阅读、五图观察与代码实验">${ICON_SITE}全站<span class="wide">总览</span></a>
<button class="pill" data-practice type="button" aria-haspopup="dialog" aria-controls="practice" hidden>练习</button>
<button class="pill" id="btn-play" type="button" data-playing="false">播放</button>
<a class="pill" href="?read" data-action="read">${ICON_BOOK}全文</a>
</div>
</header>
<div class="cap" id="capcard" role="status" aria-live="polite" aria-atomic="true"><p id="cap"></p></div>
<footer class="foot">
<p id="hint"></p><a class="pill" id="resume" hidden></a>
<div class="timeline">
<div class="track" aria-hidden="true">${data.sections.slice(1).map(s => `<i style="left:${(100 * s.first / (data.total - 1)).toFixed(2)}%"></i>`).join('')}</div>
<input id="seek" type="range" min="1" max="${data.total}" value="1" aria-label="分镜进度">
</div>
<div class="steps">
<span id="count"></span>
<button class="pill icon" id="btn-prev" type="button" aria-label="上一拍" title="上一拍">${ICON_UP}</button>
<button class="pill" id="btn-next" type="button" aria-label="下一拍"><span id="start-label">开始阅读</span>${ICON_DOWN}</button>
${onward}
</div>
</footer>
</main>
${practice(data.number, data.sections)}
<dialog id="toc" aria-labelledby="toc-title">
<div class="toc-head"><h2 id="toc-title">${splitTitle(title).filter(Boolean).map(t => `<span class="tl">${esc(t)}</span>`).join('')}</h2><button class="pill" id="toc-close" type="button">关闭</button></div>
<div class="toc-body">
<nav class="chapters" aria-label="本篇章节">
<h3>本篇章节 <button type="button" id="jump-library">换篇阅读${ICON_DOWN}</button></h3>
<ol id="toc-list"></ol>
</nav>
${library}
</div>
<p class="toc-foot">${esc(unit)}，${pager}。机器人角色为 AI 辅助制作，场景与图解由代码绘制。</p>
</dialog>
<main id="readwrap">
<nav class="read-bar" aria-label="全文阅读">
<noscript><a class="pill" href="${siteHref}#interactive">全部文章</a></noscript>
<button type="button" class="pill" id="read-toc" aria-controls="toc" aria-haspopup="dialog" hidden>${ICON_LIST}目录</button>
<a class="pill" href="?stage" data-action="stage">看分镜版</a>
<a class="pill reader-site" href="${siteHref}">全站<span class="wide">总览</span></a>
<button class="pill" data-practice type="button" aria-haspopup="dialog" aria-controls="practice" hidden>练习</button>
<a class="pill" href="index.html"><span class="wide">本篇</span>素材</a>
</nav>
<article id="read" lang="zh-CN">
<p class="read-unit">${esc(unit)}　${pager}</p>
${read}
<button class="pill practice-end" data-practice type="button" aria-haspopup="dialog" aria-controls="practice" hidden>做一道随堂练习</button>
${readNext}
<div class="read-end"><a class="pill" href="?stage" data-action="restart">从头看分镜</a><a class="pill" href="正文.md">查看正文 Markdown</a></div>
<p class="read-note">机器人角色为 AI 辅助制作，场景与图解由代码绘制。</p>
</article>
</main>
<script type="application/json" id="stage-data">${json}</script>
<script data-stage-source="progress.js">${fs.readFileSync(path.join(__dirname, 'progress.js'), 'utf8')}</script>
<script data-stage-source="stage.js">${js}</script>
</body>
</html>
`;
}

/* ---------------- 主流程 ---------------- */

function compileOne(folder, catalog = readCatalog()) {
  const dir = path.join(base, folder);
  const boardFile = path.join(dir, '分镜.json');
  if (!fs.existsSync(boardFile)) return null;
  const nn = folder.slice(0, 2);
  const { source } = catalog.get(folder);
  const board = JSON.parse(fs.readFileSync(boardFile, 'utf8'));
  const sourceLines = [];
  const allUnits = parseUnits(source, folder, sourceLines);
  const title = allUnits[0].text;
  const unit = units.find(u => Number(nn) >= u.from && Number(nn) <= u.to);
  const local = Number(nn) - unit.from + 1;
  const count = unit.to - unit.from + 1;
  const asm = assemble(allUnits, board, folder);

  const makeScenes = require(path.join(__dirname, 'stage/scenes', `${nn}.cjs`));
  const references = (source.split(/^## 资料来源\s*$/m)[1] || '').match(/^https:\/\/\S+/gm) || [];
  const scenes = makeScenes({ title, titleLines: splitTitle(title), unit, local, count, references });
  if (makeScenes.thumbnail) asm.sections.forEach(s => { s.thumbnail = makeScenes.thumbnail(s); });
  const byId = new Map(scenes.map(s => [s.id, s]));
  asm.beats.forEach((b, i) => {
    const sc = byId.get(b.scene);
    if (!sc) throw new Error(`${folder} 分镜第 ${i + 1} 拍：没有场景「${b.scene}」`);
    if (!sc.cams[b.cam]) throw new Error(`${folder} 分镜第 ${i + 1} 拍：场景「${b.scene}」没有镜头「${b.cam}」`);
  });
  /* step 与 focus 要对得上场景。写错名字时聚焦会把整个画面压暗或藏光，而 stage-browser 的版面检查
   * 对被压暗的元素不设防，会空过；所以在构建时就拦住。 */
  asm.beats.forEach((b, i) => {
    const sc = byId.get(b.scene);
    const where = `${folder} 分镜第 ${i + 1} 拍（场景 ${b.scene}）`;
    const els = [...sc.svg.matchAll(/<g class="s [^"]*" data-at="(\d+)"(?: data-until="(\d+)")?(?: data-n="([^"]*)")?/g)]
      .map(m => ({ at: Number(m[1]), until: m[2] == null ? null : Number(m[2]), n: m[3] || '' }));
    const last = els.length ? Math.max(...els.map(e => e.at)) : 0;
    if (!Number.isInteger(b.step) || b.step < 0 || b.step > last) throw new Error(`${where}：step ${b.step} 超出该场景的步号范围 0–${last}`);
    if (b.solo && !(b.focus && b.focus.length)) throw new Error(`${where}：solo 要和 focus 一起写`);
    for (const f of b.focus || []) {
      const hit = els.filter(e => e.n === f || e.n.startsWith(f + '.'));
      if (!hit.length) throw new Error(`${where}：focus 里的「${f}」在场景里没有任何元素叫这个名字（或以「${f}.」开头）`);
      if (!hit.some(e => e.at <= b.step && (e.until == null || b.step < e.until))) throw new Error(`${where}：focus 里的「${f}」在 step ${b.step} 时还没出现或已消失`);
    }
  });
  const used = new Set(asm.beats.map(b => b.scene));
  const activeScenes = scenes.filter(s => used.has(s.id));

  const sceneSvgs = activeScenes.map(s =>
    `<svg class="scene" data-scene="${s.id}" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="分镜画面" aria-hidden="true" focusable="false"><g class="cam">${s.svg}</g></svg>`).join('\n');
  const { section, answer, hint, why } = questions[nn];
  const data = {
    number: nn, practice: { section, answer, hint, why },
    total: asm.beats.length, sectionCount: asm.sectionCount, sections: asm.sections,
    scenes: Object.fromEntries(activeScenes.map(s => [s.id, { cams: s.cams }])), beats: asm.beats
  };
  const summary = (fs.readFileSync(path.join(dir, '发布文案.md'), 'utf8').match(/## 摘要\s+```text\n([\s\S]*?)\n```/) || [, title])[1];
  const siteHref = path.relative(dir, path.join(root, 'library.html')).split(path.sep).map(encodeURIComponent).join('/');
  const html = page({ title, summary, sceneSvgs, data, read: renderRead(source, title, dir, board, sourceLines), unit: unit.name, local, count, ...libraryNav(folder, catalog), siteHref });
  return { folder, html, beats: asm.beats.length, consumed: asm.consumed, total: asm.total, bytes: Buffer.byteLength(html), complete: !!board.complete };
}

function renderOne(folder, catalog) {
  const result = compileOne(folder, catalog);
  if (!result) return null;
  const { html, ...stats } = result;
  fs.writeFileSync(path.join(base, folder, '互动版.html'), html);
  return stats;
}

/* 写分镜时的参照：列出一篇正文的全部文字单元，标出已被分镜取走的部分（没有分镜.json 的文章也能列）。 */
function listUnits(folder) {
  const dir = path.join(base, folder);
  const units = parseUnits(fs.readFileSync(path.join(dir, '正文.md'), 'utf8'), folder);
  const boardFile = path.join(dir, '分镜.json');
  const used = fs.existsSync(boardFile)
    ? JSON.parse(fs.readFileSync(boardFile, 'utf8')).beats.reduce((n, b) => n + (b.take == null ? 1 : b.take), 0) : 0;
  units.forEach((u, i) => console.log(`${String(i).padStart(3)} ${i < used ? '已分' : '    '} ${u.type.padEnd(3)} ${u.text}`));
  console.log(`${folder}：共 ${units.length} 个文字单元，分镜已取走 ${Math.min(used, units.length)} 个`);
}

/* 用法：node .site/render_stage.cjs [编号或文件夹名] [--units]
 * 编号可以只写两位（01）。--units 只列文字单元，不生成页面。 */
function main() {
  const args = process.argv.slice(2);
  const only = args.find(a => !a.startsWith('--'));
  const folders = fs.readdirSync(base).filter(n => /^\d\d_/.test(n)).sort()
    .filter(n => !only || n === path.basename(only) || n.startsWith(only + '_'));
  if (!folders.length) { console.error('没有匹配的文章：' + only); process.exit(1); }
  if (args.includes('--units')) {
    folders.forEach(listUnits);
  } else {
    const catalog = readCatalog();
    const done = folders.map(folder => renderOne(folder, catalog)).filter(Boolean);
    done.forEach(r => console.log(`互动版 ${r.folder.slice(0, 2)}：${r.beats} 拍，正文 ${r.consumed}/${r.total} 句${r.complete ? '' : '（样片）'}，${(r.bytes / 1024).toFixed(0)}KB`));
    if (!done.length) console.log('没有带 分镜.json 的文章，跳过互动版');
  }
}

module.exports = { parseUnits, assemble, compileOne, renderOne, readCatalog };
if (require.main === module) main();
