/* 互动版运行时：一次手势一拍的分镜阅读器。
 * 经典脚本，无依赖，双击 file:// 也能运行。
 * 不依赖浏览器的滚动：滚轮、触摸、键盘各自折算成「前进一拍 / 后退一拍」，画面固定不动，
 * 所以触控板惯性、鼠标滚轮、手指轻划在各浏览器里表现一致。
 * 纯函数在 Node 下经 module.exports 暴露，供单元测试。 */
(function () {
  'use strict';

  /* ---------------- 纯函数 ---------------- */

  /* 自动播放时每拍停留的秒数：按字数估读，已含 0.7s 的镜头移动。 */
  function dwell(chars) {
    return Math.min(12, Math.max(2.4, 1.4 + 0.14 * chars));
  }

  /* 把世界坐标里的矩形 rect=[x,y,w,h] 等比放进 area={x,y,w,h} 并居中。 */
  function fitCamera(rect, area) {
    var s = Math.min(area.w / rect[2], area.h / rect[3]);
    return {
      s: s,
      x: area.x + (area.w - rect[2] * s) / 2 - rect[0] * s,
      y: area.y + (area.h - rect[3] * s) / 2 - rect[1] * s
    };
  }

  /* 元素在第 i 拍是否可见：at 起、until 前。 */
  function visibleAt(at, until, i) {
    return i >= at && (until == null || i < until);
  }

  /* 元素名 name 是否被聚焦列表点名：全等，或以 "<项>." 开头。 */
  function focusHit(focus, name) {
    for (var k = 0; k < focus.length; k++) {
      if (name === focus[k] || name.indexOf(focus[k] + '.') === 0) return true;
    }
    return false;
  }

  /* '#b12' → 第 12 拍（下标 11）；无效返回 -1。 */
  function parseBeatHash(hash, total) {
    var m = /^#b(\d+)$/.exec(hash || '');
    if (!m) return -1;
    var n = Number(m[1]);
    return n >= 1 && n <= total ? n - 1 : -1;
  }
  function formatBeatHash(i) { return '#b' + (i + 1); }

  /* 滚轮手势限流：一次手势只前进一拍。feed(dy, t) 返回 +1 / -1 / 0；t 是毫秒时间戳，由调用方传入，
   * 所以测试可以喂合成的事件序列。
   * 触控板松手后还会有一两秒的惯性事件：翻页后锁住，通常在事件流停顿 quiet 毫秒后解锁。
   * 锁定期间有两种情况视为读者又发起了一次手势：
   *   1) 锁定 minLock 毫秒后，增量突然比最近的平均值大得多（在惯性上又甩了一下）；
   *   2) 锁定 restart 毫秒后，增量仍不小于本次手势峰值的 restartRatio（一直在匀速滚动的鼠标滚轮）。 */
  function createWheelGate(options) {
    var o = { threshold: 18, quiet: 130, minLock: 350, reaccel: 1.7, restart: 900, restartRatio: 0.7 };
    for (var key in options) o[key] = options[key];
    var sum = 0, locked = false, lastT = -1e9, lockedAt = 0, avg = 0, peak = 0;
    var lastDelta = 0, samples = 0;
    return {
      feed: function (dy, t) {
        var a = Math.abs(dy);
        if (!a) return 0;
        var gap = t - lastT;
        // 浏览器忙时同一次滑动也可能间隔近 200ms。已有连续样本、同向且仍在
        // 加速段或惯性衰减段时容忍短暂卡顿。独立滚轮刻度、反向手势照常解锁。
        var last = Math.abs(lastDelta);
        var ramp = a > last && last === peak && avg < last;
        var coasting = a < last;
        var continuing = locked && samples >= 2 && gap < o.minLock && dy * lastDelta > 0 && (ramp || coasting);
        if (gap > o.quiet && !continuing) {
          locked = false; sum = 0; avg = 0; peak = 0; samples = 0;
        }
        lastT = t;
        lastDelta = dy;
        samples++;
        var prev = avg;
        avg = prev ? prev * 0.6 + a * 0.4 : a;
        if (locked) {
          peak = Math.max(peak, a);
          var since = t - lockedAt;
          var surge = !ramp && since > o.minLock && a > prev * o.reaccel + 8;
          var steady = !continuing && since > o.restart && a >= peak * o.restartRatio && a >= 20;
          if (!surge && !steady) return 0;
          locked = false; sum = 0;
        }
        sum += dy;
        if (Math.abs(sum) < o.threshold) return 0;
        var dir = sum > 0 ? 1 : -1;
        sum = 0; locked = true; lockedAt = t; peak = a;
        return dir;
      }
    };
  }

  /* 触摸滑动：手指上滑为前进。慢拖需要 48px，快速一划 24px 即可；斜着划不算。 */
  function swipeStep(dx, dy, ms) {
    var ay = Math.abs(dy), ax = Math.abs(dx);
    if (ay < ax * 1.2) return 0;
    if (ay >= 48 || (ay >= 24 && ms < 220)) return dy < 0 ? 1 : -1;
    return 0;
  }

  /* 画面区：为顶栏和字幕卡留出位置。capH 是字幕卡实际占的高度（含它离底边的距离），
   * 由页面量出，所以短句子给画面留更多地方；静默拍（封面）没有字幕卡，只留底栏。 */
  function artArea(w, h, capH) {
    var portrait = w / h < 0.85;
    var top = portrait ? 56 : 64;
    var bottom = capH ? capH + 14 : 64;
    return { x: 0, y: top, w: w, h: Math.max(120, h - top - bottom), portrait: portrait };
  }

  var api = {
    dwell: dwell, fitCamera: fitCamera, visibleAt: visibleAt, focusHit: focusHit,
    parseBeatHash: parseBeatHash, formatBeatHash: formatBeatHash,
    createWheelGate: createWheelGate, swipeStep: swipeStep, artArea: artArea
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  /* ---------------- 页面 ---------------- */

  var dataEl = document.getElementById('stage-data');
  if (!dataEl) return;
  var data = JSON.parse(dataEl.textContent);
  var beats = data.beats;
  var total = beats.length;
  var root = document.documentElement;
  var $ = function (sel, scope) { return (scope || document).querySelector(sel); };
  var $$ = function (sel, scope) { return Array.prototype.slice.call((scope || document).querySelectorAll(sel)); };

  var stage = $('#stage');
  var capText = $('#cap');
  var capCard = $('#capcard');
  var count = $('#count');
  var hint = $('#hint');
  var secNum = $('#sec-num');
  var secName = $('#sec-name');
  var secPill = $('#sec');
  var seek = $('#seek');
  var onward = $('.onward');
  var fullTextLinks = $$('.hud [data-action="read"], .skip');
  var startLabel = $('#start-label');
  var btnPrev = $('#btn-prev');
  var btnNext = $('#btn-next');
  var btnPlay = $('#btn-play');
  var btnToc = $('#btn-toc');
  var toc = $('#toc');
  var readToc = $('#read-toc');
  var practice = $('#practice');
  var readMarkers = $$('#read [data-beat]');
  var readBar = $('.read-bar');

  var log = createReadingLog(function () { return window.localStorage; });
  var resume = $('#resume');
  var cur = -1;
  var playing = false;
  var timer = 0;
  var lastScene = null;
  var urlTimer = 0;
  var flipState = {};

  /* 每个场景自己编步号（0 起）；每一拍在分镜里声明自己对应哪一步。 */
  var scenes = {};
  $$('.scene').forEach(function (svg) {
    var timed = $$('[data-at]', svg);
    timed.forEach(function (el) {
      el._at = Number(el.getAttribute('data-at'));
      var un = el.getAttribute('data-until');
      el._until = un == null ? null : Number(un);
    });
    scenes[svg.getAttribute('data-scene')] = { el: svg, cam: $('.cam', svg), timed: timed, hits: $$('.hit', svg) };
  });

  function mode() { return root.getAttribute('data-mode'); }

  /* ---- 渲染：状态只由（场景、步号、镜头）决定，所以跳转和逐拍走得到同样的画面 ---- */

  function setOn(sc, step) {
    for (var k = 0; k < sc.timed.length; k++) {
      var on = visibleAt(sc.timed[k]._at, sc.timed[k]._until, step);
      sc.timed[k].classList.toggle('on', on);
      sc.timed[k].setAttribute('aria-hidden', String(!on));
    }
  }

  /* 聚焦：这一拍点名的元素保持原样，其余压暗（solo 时整个藏起来）。镜头放大时用，
   * 免得露出一半的邻居显得像出错。名字用 data-n。 */
  function setFocus(sc, focus, solo) {
    var has = !!(focus && focus.length);
    sc.el.classList.toggle('has-focus', has);
    sc.el.classList.toggle('solo', has && !!solo);
    for (var k = 0; k < sc.timed.length; k++) {
      var e = sc.timed[k];
      e.classList.toggle('focus', has && focusHit(focus, e.getAttribute('data-n') || ''));
    }
  }

  /* how：'instant' 直接到位；'enter' 刚切入场景，先复位再让元素依次出现；'diff' 同场景内只动变化的元素。 */
  function applyElements(i, how) {
    var b = beats[i];
    var sc = scenes[b.scene];
    if (!sc) return;
    if (how === 'instant') {
      sc.el.classList.add('snap');
      setOn(sc, b.step);
      setFocus(sc, b.focus, b.solo);
      void sc.el.getBoundingClientRect();
      sc.el.classList.remove('snap');
    } else if (how === 'enter') {
      sc.el.classList.add('snap');
      sc.timed.forEach(function (e) { e.classList.remove('on'); });
      setFocus(sc, b.focus, b.solo);
      void sc.el.getBoundingClientRect();
      sc.el.classList.remove('snap');
      setOn(sc, b.step);
    } else {
      setOn(sc, b.step);
      setFocus(sc, b.focus, b.solo);
    }
  }

  function orient() {
    stage.setAttribute('data-orient', artArea(innerWidth, innerHeight).portrait ? 'portrait' : 'landscape');
  }

  function applyCamera(i, instant) {
    var b = beats[i];
    var sc = scenes[b.scene];
    if (!sc) return;
    var cam = data.scenes[b.scene].cams[b.cam];
    var area = artArea(innerWidth, innerHeight, b.quiet ? 0 : innerHeight - capCard.getBoundingClientRect().top);
    // 刘海屏与横屏手势区也要留白。普通视口沿用每篇已有的镜头范围。
    var style = getComputedStyle(stage);
    var dx = parseFloat(style.paddingLeft), dy = parseFloat(style.paddingTop);
    area.x += dx;
    area.w -= dx + parseFloat(style.paddingRight);
    area.y += dy;
    area.h = Math.max(1, area.h - dy - (b.quiet ? parseFloat(style.paddingBottom) : 0));
    var rect = area.portrait ? cam.p : cam.l;
    var t = fitCamera(rect, area);
    var g = sc.cam;
    if (instant) g.style.transition = 'none';
    g.style.transform = 'translate(' + t.x.toFixed(2) + 'px,' + t.y.toFixed(2) + 'px) scale(' + t.s.toFixed(4) + ')';
    if (instant) { void g.getBoundingClientRect(); g.style.transition = ''; }
  }

  function applyScene(i) {
    var id = beats[i].scene;
    if (id === lastScene) return false;
    if (stage.contains(document.activeElement) && document.activeElement.closest('.hit')) {
      stage.focus({ preventScroll: true });
    }
    Object.keys(scenes).forEach(function (key) {
      scenes[key].el.classList.toggle('is-active', key === id);
      scenes[key].el.setAttribute('aria-hidden', String(key !== id));
    });
    lastScene = id;
    return true;
  }

  /* 静默拍（封面）：字幕卡不显示，但文字仍写进状态区，读屏照样播报。 */
  function applyCaption(i, instant) {
    var b = beats[i];
    capText.innerHTML = b.html || '';
    capText.setAttribute('data-kind', b.kind || 'text');
    capCard.classList.toggle('quiet', !!b.quiet);
    capText.classList.remove('in');
    if (!instant && !b.quiet) {
      void capText.offsetWidth;
      capText.classList.add('in');
    }
  }

  function applyHud(i) {
    var b = beats[i];
    var sec = data.sections[b.section];
    secNum.textContent = sec.num ? sec.num + '/' + data.sectionCount : '';
    secName.textContent = sec.label;
    secPill.hidden = !sec.label;
    seek.value = i + 1;
    seek.parentElement.style.setProperty('--progress', (100 * i / (total - 1)) + '%');
    seek.setAttribute('aria-valuetext', sec.label + '，第 ' + (i + 1) + ' 拍，共 ' + total + ' 拍');
    count.textContent = (i + 1) + ' / ' + total;
    btnPrev.disabled = i <= 0;
    var last = i === total - 1;
    var focused = document.activeElement;
    startLabel.hidden = i !== 0;
    btnNext.setAttribute('aria-label', i ? '下一拍' : '开始阅读，下一拍');
    btnNext.hidden = last;
    onward.hidden = !last;
    if (last && focused === btnNext) onward.focus({ preventScroll: true });
    if (!last && focused === onward) btnNext.focus({ preventScroll: true });
    var saved = i === 0 && log.position(data.number, total);
    resume.hidden = !saved;
    if (saved) {
      resume.href = '?' + saved.mode + formatBeatHash(saved.beat - 1);
      resume.textContent = '续读第 ' + saved.beat + ' 拍';
    }
    hint.hidden = i !== 0 || !!saved;
    fullTextLinks.forEach(function (a) {
      a.href = '?read' + formatBeatHash(i);
    });
  }

  function syncUrl(i) {
    clearTimeout(urlTimer);
    urlTimer = setTimeout(function () {
      if (mode() !== 'stage') return;
      try { history.replaceState(null, '', location.pathname + location.search + formatBeatHash(i)); } catch (e) { /* Safari 限频时忽略 */ }
    }, 200);
  }

  function render(i, opts) {
    opts = opts || {};
    i = Math.max(0, Math.min(total - 1, i));
    if (i === cur && !opts.force) return;
    orient();
    var changed = applyScene(i);
    cur = i;
    applyCaption(i, opts.instant);   // 先排字幕：镜头要按字幕卡的实际高度留白
    applyElements(i, opts.instant ? 'instant' : changed ? 'enter' : 'diff');
    syncInteractions();
    applyCamera(i, opts.instant || changed);
    applyHud(i);
    syncUrl(i);
    queuePosition();
    schedule();
  }

  function go(i, fromAuto) {
    if (!fromAuto) stopPlay();
    render(i);
  }
  function step(dir, fromAuto) { go(cur + dir, fromAuto); }

  /* ---- 自动播放：读者一操作就停 ---- */

  function stopPlay() {
    if (!playing) return;
    playing = false;
    clearTimeout(timer);
    btnPlay.setAttribute('data-playing', 'false');
    btnPlay.textContent = '播放';
  }
  function startPlay() {
    if (cur >= total - 1) render(0);
    playing = true;
    btnPlay.setAttribute('data-playing', 'true');
    btnPlay.textContent = '暂停';
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    if (!playing || document.hidden || mode() !== 'stage') return;
    timer = setTimeout(function () {
      if (cur >= total - 1) { stopPlay(); return; }
      step(1, true);
    }, dwell(beats[cur].chars || 0) * 1000);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) clearTimeout(timer); else schedule();
  });

  /* ---- 输入：滚轮、触摸、键盘各自折算成一拍 ---- */

  var gate = createWheelGate();
  function inDialog(t) { return !!(t && t.closest && t.closest('dialog')); }

  /* 挂在 document 上：光标停在顶栏按钮上时滚轮也要接管。 */
  document.addEventListener('wheel', function (e) {
    if (mode() !== 'stage' || e.ctrlKey || toc.open || practice.open || inDialog(e.target)) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.5) return;   // 横向手势留给浏览器（后退/前进）
    e.preventDefault();
    if (e.deltaY) stopPlay();   // 自动播放中读者一动滚轮就接管，哪怕这一下没够翻页
    var unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    var dir = gate.feed(e.deltaY * unit, e.timeStamp);
    if (dir) step(dir);
  }, { passive: false });

  var touch = null;
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', function () {
      stage.classList.toggle('zoomed', window.visualViewport.scale > 1);
    });
  }
  document.addEventListener('touchstart', function (e) {
    if (mode() !== 'stage' || toc.open || practice.open || inDialog(e.target) || e.target === seek || e.touches.length !== 1 ||
        (window.visualViewport && window.visualViewport.scale > 1)) { touch = null; return; }
    var p = e.touches[0];
    touch = { x: p.clientX, y: p.clientY, t: e.timeStamp };
  }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (!touch) return;
    var p = e.changedTouches[0], t0 = touch;
    touch = null;
    var dir = swipeStep(p.clientX - t0.x, p.clientY - t0.y, e.timeStamp - t0.t);
    if (dir) step(dir);
  });
  document.addEventListener('touchcancel', function () { touch = null; });

  /* 键盘：焦点在按钮或链接上时，空格和回车留给它们自己。 */
  document.addEventListener('keydown', function (e) {
    if (mode() !== 'stage' || e.ctrlKey || e.metaKey || e.altKey || toc.open || practice.open) return;
    var t = e.target;
    if (t && t.closest && t.closest('input,textarea,select,[contenteditable]')) return;
    var key = e.key;
    var onControl = t && t.closest && t.closest('button,a,.hit');
    if ((key === ' ' || key === 'Enter') && onControl) return;
    var dir = 0, to = -1;
    if (key === 'ArrowDown' || key === 'ArrowRight' || key === 'PageDown' || (key === ' ' && !e.shiftKey)) dir = 1;
    else if (key === 'ArrowUp' || key === 'ArrowLeft' || key === 'PageUp' || (key === ' ' && e.shiftKey)) dir = -1;
    else if (key === 'Home') to = 0;
    else if (key === 'End') to = total - 1;
    else return;
    e.preventDefault();
    if (e.repeat) return;
    if (to >= 0) go(to); else step(dir);
  });

  seek.addEventListener('input', function () {
    stopPlay();
    render(Number(seek.value) - 1, { instant: true });
  });
  seek.addEventListener('pointerdown', stopPlay);
  btnPrev.addEventListener('click', function () { step(-1); });
  btnNext.addEventListener('click', function () { step(1); });
  btnPlay.addEventListener('click', function () { if (playing) stopPlay(); else startPlay(); });

  /* 翻面是独立的阅读动作，不推动拍号；横竖屏共用同一张卡的状态。 */
  function syncInteractions() {
    Object.keys(scenes).forEach(function (id) {
      var sc = scenes[id];
      sc.hits.forEach(function (hit) {
        var host = hit.closest('.s');
        var shown = id === lastScene && host.classList.contains('on') && getComputedStyle(host).display !== 'none' &&
          !(sc.el.classList.contains('solo') && !host.classList.contains('focus'));
        hit.setAttribute('tabindex', shown ? '0' : '-1');
        var key = hit.getAttribute('data-flip');
        if (!key) return;
        var reveal = !!(beats[cur] && beats[cur].reveal);
        var stateKey = (reveal ? cur + ':' : '') + key;
        var flipped = flipState[stateKey] == null ? reveal : flipState[stateKey];
        hit.classList.toggle('is-flipped', flipped);
        hit.setAttribute('aria-pressed', String(flipped));
        hit.setAttribute('aria-label', hit.getAttribute(flipped ? 'data-back-label' : 'data-front-label'));
      });
    });
    var focused = document.activeElement;
    if (focused && focused.matches('.hit') && focused.getAttribute('tabindex') !== '0') {
      stage.focus({ preventScroll: true });
    }
  }
  function flip(hit) {
    if (!hit || hit.getAttribute('tabindex') !== '0') return;
    stopPlay();
    var key = (beats[cur].reveal ? cur + ':' : '') + hit.getAttribute('data-flip');
    flipState[key] = !hit.classList.contains('is-flipped');
    syncInteractions();
  }
  stage.addEventListener('click', function (e) {
    var hit = e.target.closest && e.target.closest('[data-flip]');
    if (hit) { e.preventDefault(); flip(hit); }
  });
  stage.addEventListener('keydown', function (e) {
    var hit = e.target.closest && e.target.closest('[data-flip]');
    if (!hit || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault(); e.stopPropagation();
    if (!e.repeat) flip(hit);
  });

  /* ---- 随堂练习：只在读者主动回看时改变位置。 ---- */
  var choices = $$('.choice', practice);
  var prompt = $('#prompt');
  function openPractice() {
    stopPlay();
    choices.forEach(function (button) {
      button.removeAttribute('data-result');
      button.removeAttribute('aria-disabled');
    });
    prompt.textContent = '选一个答案，看看理由。';
    prompt.removeAttribute('data-result');
    practice.showModal();
    practice.scrollTop = 0;
  }
  if (practice.showModal) $$('[data-practice]').forEach(function (button) {
    button.hidden = false;
    button.addEventListener('click', openPractice);
  });
  choices.forEach(function (button, i) {
    button.addEventListener('click', function () {
      if (button.hasAttribute('aria-disabled')) return;
      var correct = i === data.practice.answer;
      var result = correct ? 'correct' : 'retry';
      log.answer(data.number, result);
      button.dataset.result = prompt.dataset.result = result;
      choices.forEach(function (option) {
        if (correct || option === button) option.setAttribute('aria-disabled', 'true');
      });
      prompt.textContent = correct ? '答对了！' + data.practice.why : '再想想。' + data.practice.hint;
      prompt.scrollIntoView({ block: 'nearest' });
    });
  });
  $('#practice-close').addEventListener('click', function () { practice.close(); });
  $('#revisit').addEventListener('click', function () {
    practice.close();
    var index = data.sections[data.practice.section].first;
    if (mode() === 'read') jumpToText(index, true);
    else { go(index); stage.focus({ preventScroll: true }); }
  });
  if (location.protocol === 'file:' && $('.experiment', practice)) {
    $('.experiment', practice).textContent += '（需本地服务）';
  }

  /* ---- 目录 ---- */

  function buildToc() {
    var list = $('#toc-list');
    list.innerHTML = '';
    data.sections.forEach(function (sec) {
      var li = document.createElement('li');
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'toc-card';
      b.innerHTML = '<span class="toc-no"></span><span class="toc-name"></span>';
      if (sec.thumbnail) b.insertAdjacentHTML('afterbegin', sec.thumbnail);
      $('.toc-no', b).textContent = sec.num || '';
      $('.toc-no', b).setAttribute('aria-hidden', 'true');
      $('.toc-name', b).textContent = sec.label;
      b.addEventListener('click', function () {
        closeToc();
        if (mode() === 'read') jumpToText(sec.first, true);
        else go(sec.first);
      });
      li.appendChild(b);
      list.appendChild(li);
    });
  }
  function openToc() {
    stopPlay();
    var reading = mode() === 'read';
    var index = reading ? currentTextBeat() : cur;
    $$('.toc-card', toc).forEach(function (card, i) {
      if (i === beats[index].section) card.setAttribute('aria-current', 'location');
      else card.removeAttribute('aria-current');
    });
    $$('.reader-article', toc).forEach(function (link) {
      link.search = reading ? '?read' : '?stage';
    });
    if (toc.showModal) toc.showModal(); else toc.setAttribute('open', '');
    $('.toc-body', toc).scrollTop = 0;
    $('.toc-card[aria-current]', toc).scrollIntoView({ block: 'nearest' });
  }
  function closeToc() {
    if (toc.close) toc.close(); else toc.removeAttribute('open');
  }
  btnToc.addEventListener('click', openToc);
  readToc.hidden = false;
  readToc.addEventListener('click', openToc);
  toc.addEventListener('click', function (e) { if (e.target === toc) closeToc(); });
  $('#jump-library').addEventListener('click', function () {
    var title = $('#library-title');
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: 'start' });
  });
  $('#toc-close').addEventListener('click', closeToc);

  /* ---- 模式：分镜 / 全文 ---- */

  /* 改查询参数：?read 与 ?stage 互斥；空值写成无等号的形式。 */
  function queryWith(changes) {
    var p = new URLSearchParams(location.search);
    Object.keys(changes).forEach(function (name) {
      if (changes[name]) p.set(name, ''); else p.delete(name);
    });
    var qs = p.toString().replace(/=(?=&|$)/g, '');
    return location.pathname + (qs ? '?' + qs : '');
  }
  var startBeat = parseBeatHash(location.hash, total);

  // file:// 可能不允许替换查询参数；此时仍在本页完成切换。
  function modeUrl(reading, index) {
    clearTimeout(urlTimer);
    var target = queryWith({ read: reading, stage: !reading }) + formatBeatHash(index);
    try { history.replaceState(null, '', target); } catch (e) { /* 保持本地阅读 */ }
  }

  var textBeat = Math.max(0, startBeat);
  var textOffset = 0;
  function jumpToText(index, focus) {
    var marker = readMarkers[0];
    readMarkers.forEach(function (node) {
      if (Number(node.dataset.beat) <= index) marker = node;
    });
    if (focus) {
      modeUrl(true, index);
      marker.setAttribute('tabindex', '-1');
      marker.focus({ preventScroll: true });
    }
    if (!index) window.scrollTo(0, 0);
    else marker.scrollIntoView({ block: 'start' });
    textBeat = index;
    textOffset = window.scrollY;
    queuePosition();
  }

  // 未滚动时原拍返回，同段的多拍不会丢失。滚动后从顶部可见的段落接着看。
  function currentTextBeat() {
    if (Math.abs(window.scrollY - textOffset) < 2) return textBeat;
    if (window.scrollY <= 0) return 0;
    if (window.scrollY + innerHeight >= root.scrollHeight - 2) return total - 1;
    var top = readBar.getBoundingClientRect().bottom + 32;
    var index = 0;
    for (var j = 0; j < readMarkers.length; j++) {
      var marker = readMarkers[j];
      if (marker.getBoundingClientRect().top > top) break;
      index = Number(marker.dataset.beat);
    }
    return index;
  }

  // 只在位置变化时写入。离开前冲刷最后一次拖动，空闲的旧标签页不抢回书签。
  var positionTimer = 0;
  function queuePosition() {
    clearTimeout(positionTimer);
    positionTimer = setTimeout(flushPosition, 200);
  }
  function flushPosition() {
    if (!positionTimer) return;
    clearTimeout(positionTimer);
    positionTimer = 0;
    var index = mode() === 'read' ? currentTextBeat() : cur;
    log.save(data.number, index + 1, mode());
  }
  window.addEventListener('scroll', function () {
    if (mode() === 'read') queuePosition();
  }, { passive: true });
  window.addEventListener('pagehide', flushPosition);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) flushPosition();
  });

  $$('[data-action]').forEach(function (el) {
    el.addEventListener('click', function (e) {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      var action = el.getAttribute('data-action');
      if (action === 'read') {
        stopPlay();
        root.setAttribute('data-mode', 'read');
        jumpToText(Math.max(0, cur), true);
      } else {
        var index = action === 'restart' ? 0 : currentTextBeat();
        modeUrl(false, index);
        root.setAttribute('data-mode', 'stage');
        render(index, { force: true, instant: true });
        stage.focus({ preventScroll: true });
      }
    });
  });

  window.addEventListener('hashchange', function () {
    var i = parseBeatHash(location.hash, total);
    if (i < 0) return;
    if (practice.open) practice.close();
    if (toc.open) closeToc();
    if (mode() === 'stage') go(i);
    else jumpToText(i, false);
  });
  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (mode() !== 'stage' || cur < 0) return;
      // 调整窗口只重排镜头和可点击区域，不重播字幕、重置播放计时或改写地址。
      orient();
      syncInteractions();
      applyCamera(cur, true);
    }, 80);
  });

  /* ---- 启动 ---- */

  buildToc();
  if (hint) hint.textContent = matchMedia('(pointer: coarse)').matches ? '上滑翻页' : '滚动或按 ↓ 翻页';
  var begin = function () {
    if (mode() === 'stage') render(Math.max(startBeat, 0), { force: true, instant: true });
    else if (startBeat > 0) jumpToText(startBeat, false);
    if (practice.showModal && new URLSearchParams(location.search).has('practice')) {
      openPractice();
      try { history.replaceState(null, '', queryWith({ practice: false }) + location.hash); } catch (_) { /* 本地文件 */ }
    }
    requestAnimationFrame(function () { requestAnimationFrame(function () { stage.classList.add('ready'); }); });
  };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(begin, begin); else begin();
})();
