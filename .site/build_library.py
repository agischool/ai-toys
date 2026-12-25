"""Generate file://-friendly publication pages from the existing Markdown and PNGs."""
from html import escape
from pathlib import Path
from urllib.parse import quote, unquote
import os
import re
import json

ROOT = Path(__file__).resolve().parents[1]
PYTHON = ROOT / 'Python实现'
SERIAL_UNITS = json.loads((ROOT / '.site/serial_units.json').read_text(encoding='utf-8'))
OBSERVATION_ALTS = json.loads((ROOT / '.site/observation_alts.json').read_text(encoding='utf-8'))
# (目录名, 显示名, 系列简介, 发布文案字段, 状态)
SERIES = (
    ('少年AI观察室', '少年 AI 观察室', '用 5 张图，沿着一条计算路线观察 AI。', '正文', '已完结'),
    ('青少年AI科普连载', '青少年 AI 科普连载', '五套可以独立阅读的短系列，每套 4—6 篇。选择一个感兴趣的问题开始。', '摘要', '已完结'),
)


def url(page, target):
    return quote(os.path.relpath(target, page.parent).replace(os.sep, '/'), safe='/')


def link(page, target, label, css=''):
    if target.name == 'README.md':
        target = ROOT / '.site/readmes' / target.relative_to(ROOT).with_suffix('.html')
    classes = f' class="{css}"' if css else ''
    return f'<a{classes} href="{url(page, target)}">{escape(label)}</a>'


def read_posts(folder):
    posts = []
    for directory in sorted(folder.iterdir()):
        if not directory.is_dir() or not re.match(r'^\d{2}_', directory.name):
            continue
        text = (directory / '发布文案.md').read_text(encoding='utf-8')
        fields = dict(re.findall(r'^## ([^\n]+)\n+```text\n(.*?)\n```', text, re.M | re.S))
        if set(fields) not in ({'标题', '正文'}, {'标题', '摘要'}):
            raise ValueError(f'Unexpected publication fields: {directory}')
        covers = sorted(directory.glob('*横版*.png')) or sorted(directory.glob('*主封面*.png'))
        if len(covers) != 1:
            raise ValueError(f'Expected one wide cover: {directory}')
        posts.append({'directory': directory, 'number': directory.name[:2],
                      'title': fields['标题'], 'fields': fields, 'cover': covers[0]})
    if folder.name == '少年AI观察室':
        if len(posts) != 16 or {p['number'] for p in posts} != set(OBSERVATION_ALTS):
            raise ValueError(f'Expected 16 observation posts with matching alternative text: {folder}')
    numbers = [int(post['number']) for post in posts]
    if not numbers or numbers != list(range(1, len(posts) + 1)):
        raise ValueError(f'Post numbers must be contiguous from 01: {folder}')
    return posts


def write_page(page, title, meta, intro, body, kind='page', hero_html=''):
    css = url(page, ROOT / '.site/library.css')
    js = url(page, ROOT / '.site/library.js')
    progress = ''
    if kind in ('home', 'reading'):
        progress = f'<script src="{url(page, ROOT / ".site/progress.js")}" defer></script>'
    destinations = [
        (ROOT / 'index.html', '互动阅读'), (ROOT / 'library.html', '全站总览'),
        (ROOT / '少年AI观察室/index.html', '五图观察'), (PYTHON / 'index.html', '代码实验'),
        (ROOT / '.site/readmes/README.html', '项目说明'),
    ]
    nav = ''
    for target, label in destinations:
        if target == page:
            current = ' aria-current="page"'
        elif (target.parent != ROOT and target.parent in page.parents) or (label == '互动阅读' and ROOT / '青少年AI科普连载' in page.parents):
            current = ' aria-current="location"'
        else:
            current = ''
        nav += f'<a href="{url(page, target)}"{current}>{label}</a>'
    readme = page.parent / 'README.md'
    footer = link(page, readme, '阅读项目说明', 'text-link') if readme.exists() else link(page, page.parent / '发布文案.md', '查看 Markdown 原稿', 'text-link')
    meta_html = f'<p class="hero-meta">{meta}</p>' if meta else ''
    lead = f'<p class="intro">{escape(intro)}</p>' if intro else ''
    hero = hero_html or f'<section class="hero">{meta_html}<h1>{escape(title)}</h1>{lead}</section>'
    brand = f'<a class="brand" href="{url(page, ROOT / "library.html")}">看得见的 AI</a>'
    page.write_text(f'''<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#fffdf6">
<title>{escape(title)} · 看得见的 AI</title><meta name="description" content="{escape(intro or title, quote=True)}">
<link rel="stylesheet" href="{css}">{progress}<script src="{js}" defer></script></head>
<body data-page="{kind}"><a class="skip" href="#main">跳到正文</a>
<header><div class="header-inner">{brand}<nav aria-label="主导航">{nav}</nav></div></header>
<main id="main">{hero}
{body}</main><footer><a href="#main">回到顶部 ↑</a>{footer}</footer></body></html>
''', encoding='utf-8')


def copy_panel(label, value, index):
    rows = min(16, max(2, len(value.splitlines()) + 1)) if label != '摘要' else 4
    return f'''<section class="copy-panel">
<div class="copy-head"><h3><label for="copy-{index}">{escape(label)}</label></h3>
<button type="button" class="button" data-copy="copy-{index}" data-status="status-{index}" hidden>复制{escape(label)}</button></div>
<textarea id="copy-{index}" readonly rows="{rows}" spellcheck="false">{escape(value)}</textarea>
<p class="hint" id="status-{index}" role="status">复制后粘贴到公众号{'描述' if label == '正文' else label}栏。</p></section>'''


def figure(page, path, title, alt):
    # Reserve the original image's aspect ratio even when it is still off-screen.
    with path.open('rb') as file:
        header = file.read(24)
    if header[:8] != b'\x89PNG\r\n\x1a\n' or header[12:16] != b'IHDR':
        raise ValueError(f'Expected a PNG: {path}')
    width = int.from_bytes(header[16:20], 'big')
    height = int.from_bytes(header[20:24], 'big')
    href = url(page, path)
    return f'''<figure class="figure">
<a href="{href}"><img src="{href}" width="{width}" height="{height}" alt="{escape(alt)}" loading="lazy" decoding="async"></a>
<figcaption><span>{escape(title)}</span><a class="text-link" href="{href}" download="{escape(path.name)}" aria-label="保存图片，{escape(title)}">保存图片</a></figcaption></figure>'''


VIEWER = '''<dialog class="viewer" aria-labelledby="viewer-title">
<form method="dialog"><strong id="viewer-title" aria-live="polite"></strong>
<button class="button secondary" autofocus>关闭</button></form>
<div class="viewer-image"></div>
<div class="viewer-actions"><button type="button" class="button secondary" data-step="-1">上一张</button>
<a class="text-link" target="_blank" rel="noopener">打开原图</a>
<button type="button" class="button secondary" data-step="1">下一张</button></div></dialog>'''


def reading_target(post):
    stage = post['directory'] / '互动版.html'
    return stage if stage.is_file() else post['directory'] / '公众号_排版.html'


def search_data(post, unit=''):
    fields = post['fields']
    terms = f'{unit} {post["title"]}'.strip()
    detail = fields.get('摘要') or fields['正文'].partition('说明：')[0]
    detail += ' ' + post['directory'].name[3:]
    return (f'data-number="{post["number"]}" data-entry="{escape(terms)}" '
            f'data-summary="{escape(" ".join(detail.split()))}"')


def search_toolbar(count, noun, placeholder):
    return f'''<div class="toolbar" role="search" hidden>
<label class="search"><span class="visually-hidden">查找{'文章' if noun == '篇' else '期数'}</span>
<input type="search" data-search data-count-unit="{noun}" placeholder="{placeholder}" autocomplete="off"></label>
<span id="result-count" role="status">{count} / {count} {noun}</span></div>'''


EMPTY = '''<p class="empty" id="empty-state" hidden>没有匹配的内容。试试更短的关键词，或<button class="text-link" type="button" data-clear>清空搜索</button>。</p>'''


def reading_rows(page, posts, unit_name):
    rows = []
    for post in posts:
        title = escape(post['title'])
        number = post['number']
        target = url(page, reading_target(post))
        material = url(page, post['directory'] / 'index.html')
        total = len(json.loads((post['directory'] / '分镜.json').read_text(encoding='utf-8'))['beats'])
        rows.append(f'''<li {search_data(post, unit_name)} data-total="{total}">
<a class="reading-title" href="{target}"><span class="index">{number}</span>{title}</a>
<a class="resume-link" hidden></a>
<a class="practice-link" href="{target}?stage&amp;practice" aria-label="第 {number} 篇随堂练习" hidden>练习</a>
<a href="{material}" class="reading-material" aria-label="排版与素材，第 {number} 篇">排版与素材</a></li>''')
    return '<ol class="reading-list" role="list">' + '\n'.join(rows) + '</ol>'


LOG_PANEL = '''<section class="log-panel" aria-label="我的学习记录" hidden>
<div class="log-resume" hidden><div><strong>上次读到</strong><h3></h3></div><a class="button"></a></div>
<div class="log-scores"><strong>随堂练习</strong><span id="practice-count"></span><div class="log-track" aria-hidden="true"></div></div>
<div class="log-controls"><div role="group" aria-label="筛选学习记录">
<button type="button" data-filter="all" aria-pressed="true">全部</button>
<button type="button" data-filter="reading" aria-pressed="false">在读</button>
<button type="button" data-filter="retry" aria-pressed="false">待复习</button>
<button type="button" data-filter="new" aria-pressed="false">还没练</button></div>
<button class="text-link" type="button" id="log-reset">清除本机记录</button></div>
<p role="status" id="log-error" hidden>暂时无法清除记录，请检查浏览器存储设置。</p>
</section>'''


def reading_library(page, folder, posts):
    nav = '<nav class="unit-nav" aria-label="按主题选读">' + ''.join(f'<a href="#{unit["id"]}">{escape(unit["name"])}</a>' for unit in SERIAL_UNITS) + '</nav>'
    toolbar = search_toolbar(len(posts), '篇', '搜索标题、主题或篇号')
    sections = []
    for unit in SERIAL_UNITS:
        group = posts[unit['from'] - 1:unit['to']]
        series = folder / (unit['id'] + '.html')
        cover = f'<a class="reading-cover" href="{url(page, reading_target(group[0]))}" aria-label="{escape(unit["name"])}，从第一篇开始"><img src="{url(page, group[0]["cover"])}" alt="" loading="lazy" width="1080" height="460"></a>'
        heading = link(page, series, unit['name'])
        sections.append(f'''<section class="reading-unit" id="{unit['id']}" data-unit aria-labelledby="heading-{unit['id']}">
<div class="reading-unit-intro">{cover}<h3 id="heading-{unit['id']}">{heading}</h3>
<p>{escape(unit['description'])}</p><a class="text-link" href="{url(page, series)}">查看本套 {len(group)} 篇</a></div>
{reading_rows(page, group, unit['name'])}</section>''')
    return f'''<section class="reading-library" id="interactive" aria-labelledby="library-heading">
<div class="reading-library-head"><h2 id="library-heading">24 篇互动阅读</h2>{toolbar}</div>
{nav}{LOG_PANEL}{''.join(sections)}{EMPTY}</section>'''


def overview(page, first_read):
    # The mascot points to a cat built from the same squares as the pixel lesson.
    mosaic = [
        '  k       k  ',
        '  kk     kk  ',
        '  kckkkkkck  ',
        '  kyycycyyk  ',
        ' kyyyyyyyyyk ',
        ' kywkyyykwyk ',
        ' kykkyyykkyk ',
        ' kcyywkwyyck ',
        '  kwwkwkwwk  ',
        '   kwwwwwk   ',
        '    kkkkk    ',
    ]
    colors = {'y': '#ffcf62', 'c': '#ee7966', 'k': '#203845', 'w': '#fffdf6'}
    pixels = ''.join(f'<rect x="{x * 14}" y="{y * 14}" width="13" height="13" rx="1.5" fill="{colors[color]}"/>'
                     for y, row in enumerate(mosaic) for x, color in enumerate(row) if color in colors)
    return f'''<section class="site-overview">
<div><h1>看得见的 AI</h1><p>从照片到“猫”字，电脑算了什么？<br>跟着图解走一遍，再动手调参数。</p>
<div class="actions">{link(page, first_read, '开始互动阅读', 'button')}<a class="text-link" href="#interactive">选读全部 24 篇</a></div></div>
<svg class="site-art" aria-hidden="true" viewBox="0 0 510 260">
<defs><pattern id="grid" width="14" height="14" patternUnits="userSpaceOnUse"><rect width="13" height="13" rx="1.5" fill="#def3ee"/></pattern></defs>
<g transform="translate(50 24) rotate(-5 98 98)">
<rect width="196" height="196" rx="10" fill="url(#grid)"/>
<path d="M0 20V0H20 M176 0H196V20 M196 176V196H176 M20 196H0V176" fill="none" stroke="#137a7f" stroke-width="5" stroke-linecap="round"/>
<g transform="translate(7 21)">{pixels}</g>
</g>
<path d="M245 40l8 -13m6 24l16 -6M24 172l-14 8m22 6l-4 11" stroke="#ee6a58" stroke-width="5" stroke-linecap="round"/>
<image href="{url(page, ROOT / '.site/assets/serial-robot-480.png')}" x="248" y="2" width="264" height="242"/>
</svg></section>'''


def project_entries(page):
    entries = [
        ('#interactive', '互动阅读', '24 篇', '从认猫到语言模型，边读边练。',
         '<path fill="#def3ee" d="M4 10q10-4 20 2 10-6 20-2v28q-10-4-20 2-10-6-20-2z"/><path d="M24 12v27M10 18h8m-8 7h8"/><path fill="#ffcf62" d="M31 18v12l8-6z"/>'),
        (url(page, ROOT / '少年AI观察室/index.html'), '五图观察', '16 期', '每期五张图，追踪计算过程。',
         '<rect x="5" y="8" width="30" height="31" rx="3" transform="rotate(-10 20 24)" fill="#ffe7df"/><rect x="12" y="10" width="31" height="31" rx="3" fill="#fff"/><circle cx="34" cy="18" r="3" fill="#ffcf62"/><path fill="#ee7966" d="M12 33l10-12 8 10 4-4 9 9v2q0 3-3 3H15q-3 0-3-3z"/>'),
        (url(page, PYTHON / 'index.html'), '代码实验', '10 个机制', '在线做实验，下载 Python 实现。',
         '<rect x="3" y="7" width="42" height="34" rx="4" fill="#fff1d2"/><path d="M3 15h42M9 11h1m5 0h1M17 23l-6 5 6 5m14-10 6 5-6 5M26 21l-4 14"/>'),
    ]
    body = '<section class="site-entries" aria-label="全站内容">'
    for href, title, meta, description, icon in entries:
        body += f'''<a class="site-entry" href="{href}">
<svg viewBox="0 0 48 48" width="48" height="48" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" fill="none" aria-hidden="true">{icon}</svg>
<div><h2>{title}<small>{meta}</small></h2><p>{description}</p></div></a>'''
    return body + '</section>'


def episode(page, folder, name, field, posts, i):
    post = posts[i]
    directory = page.parent
    title = post['title']
    serial = field == '摘要'
    if serial:
        unit = next(unit for unit in SERIAL_UNITS if unit['from'] <= i + 1 <= unit['to'])
        series_page = folder / (unit['id'] + '.html')
        local_number = i + 2 - unit['from']
        meta = link(page, series_page, unit['name']) + f'<span>第 {local_number} 篇 / 共 {unit["to"] - unit["from"] + 1} 篇 · 总索引 {post["number"]}</span>'
        intro = ''
        actions = link(page, reading_target(post), '打开互动版', 'button')
        actions += link(page, directory / '公众号_排版.html', '排版正文', 'button secondary')
        actions += link(page, directory / '正文.md', 'Markdown 原文', 'text-link')
        source = (directory / '正文.md').read_text(encoding='utf-8')
        pictures = [(directory / unquote(src), alt) for alt, src in re.findall(r'^!\[([^\]]*)\]\(([^)]+)\)', source, re.M)]
    else:
        series_page = folder / 'index.html'
        meta = link(page, series_page, name) + f'<span>第 {post["number"]} 期</span>'
        intro = post['fields'][field].partition('\n\n')[2].partition('\n\n')[0]
        alts = OBSERVATION_ALTS[post['number']]
        images = sorted((directory / '发布图片').glob('*.png'))
        if [p.name for p in images] != [f'{n:02d}.png' for n in range(1, 6)] or len(alts) != 5 or not all(alts):
            raise ValueError(f'Expected 01–05.png and five corresponding descriptions: {directory}')
        pictures = list(zip(images, alts))
        actions = '<a class="button" href="#pictures">看五张图</a><a class="text-link" href="#copy">发布文案</a>'
    actions += '<a class="text-link" href="#covers">取用封面</a>'
    body = f'<div class="actions">{actions}</div>'
    copy = '<div class="section-head" id="copy"><h2>发布文案</h2></div><div class="copy-grid">'
    copy += copy_panel('标题', title, 0) + copy_panel(field, post['fields'][field], 1) + '</div>'
    gallery = f'<div class="section-head" id="pictures"><h2>正文配图</h2><span class="meta">共 {len(pictures)} 张，点击图片逐张查看</span></div><div class="gallery">'
    gallery += ''.join(figure(page, path, f'正文图 {n:02d}', alt) for n, (path, alt) in enumerate(pictures, 1)) + '</div>'
    body += copy + gallery if serial else gallery + copy
    square = list(directory.glob('*1x1.png'))
    if len(square) != 1:
        raise ValueError(f'Expected one square cover: {directory}')
    body += '<div class="section-head" id="covers"><h2>封面</h2></div><div class="covers">'
    body += figure(page, post['cover'], '横版主封面', title + ' 横版主封面') + figure(page, square[0], '方形分享封面', title + ' 方形分享封面') + '</div>'
    body += VIEWER
    body += '<aside class="note"><p>发布前核对本期文案和配图，按实际制作方式填写平台 AI 标识，并发送手机预览。</p></aside><nav class="pager" aria-label="期数导航">'
    if i and (not serial or i + 1 > unit['from']):
        body += link(page, posts[i - 1]['directory'] / 'index.html', '← ' + posts[i - 1]['title'])
    if i < len(posts) - 1 and (not serial or i + 1 < unit['to']):
        body += link(page, posts[i + 1]['directory'] / 'index.html', posts[i + 1]['title'] + ' →')
    else:
        body += link(page, series_page, '返回系列目录 →')
    write_page(page, title, meta, intro, body + '</nav>', kind='episode')


def series_catalog(folder, name, description, field, posts):
    page = folder / 'index.html'
    if field == '摘要':
        for unit in SERIAL_UNITS:
            series_page = folder / (unit['id'] + '.html')
            group = posts[unit['from'] - 1:unit['to']]
            body = '<div class="actions">' + link(series_page, reading_target(group[0]), '开始互动阅读', 'button') + '</div>'
            body += reading_rows(series_page, group, unit['name'])
            meta = link(series_page, page, name) + f'<span>本套共 {len(group)} 篇</span>'
            write_page(series_page, unit['name'], meta, unit['description'], body, kind='reading')
            yield series_page
        body = '<div class="actions">' + link(page, reading_target(posts[0]), '开始互动阅读', 'button') + '</div>'
        body += reading_library(page, folder, posts)
        write_page(page, name, '', description, body, kind='reading')
    else:
        cards = []
        for post in posts:
            cards.append(f'''<article class="card" {search_data(post)}>
<a href="{url(page, post['directory'] / 'index.html')}">
<img src="{url(page, post['cover'])}" alt="" width="2100" height="900" loading="lazy" decoding="async">
<h2><span class="index">{post['number']}</span>{escape(post['title'])}</h2></a></article>''')
        body = search_toolbar(len(posts), '期', '搜索标题或期号') + '<div class="grid">' + ''.join(cards) + '</div>' + EMPTY
        write_page(page, name, '', description, body, kind='catalog')
    yield page
    for i, post in enumerate(posts):
        page = post['directory'] / 'index.html'
        episode(page, folder, name, field, posts, i)
        yield page


def build():
    catalog = [(ROOT / slug, name, description, field, status, read_posts(ROOT / slug))
               for slug, name, description, field, status in SERIES]
    page = ROOT / 'library.html'
    serial_folder, serial_posts = next((folder, posts) for folder, _, _, field, _, posts in catalog if field == '摘要')
    first_read = reading_target(serial_posts[0])
    hero = overview(page, first_read)
    body = project_entries(page) + reading_library(page, serial_folder, serial_posts)
    write_page(page, '全站总览', '', '互动阅读、五图观察与代码实验的完整入口。选读 24 篇互动科普，浏览 16 期五图内容，或运行 10 个机制实验。', body, kind='home', hero_html=hero)
    generated = [page]
    home = ROOT / 'index.html'
    target = url(home, first_read) + '?stage'
    home.write_text(f'''<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>互动阅读 · 看得见的 AI</title><meta http-equiv="refresh" content="0;url={escape(target, quote=True)}">
<script>(function(){{var target=new URL({json.dumps(target)},location.href);if(new URLSearchParams(location.search).has("read"))target.search="?read";target.hash=location.hash;location.replace(location.hash==="#interactive"?"library.html#interactive":target.href)}})()</script>
</head><body><p><a href="{escape(target, quote=True)}">进入互动阅读</a></p><p><a href="library.html#interactive">浏览全部 24 篇</a></p></body></html>
''', encoding='utf-8')
    generated.append(home)
    page = PYTHON / 'index.html'
    body = '<div class="actions">' + link(page, PYTHON / 'docs/chapters.html', '打开互动实验', 'button') + link(page, PYTHON / 'source/series_python/README.md', '阅读完整实现说明', 'button secondary') + link(page, PYTHON / 'docs/ai-toys-python.zip', '下载 Python 实现', 'button secondary') + '</div>'
    body += '<div class="section-head"><h2>十个机制，十个实验</h2></div><div class="lab-links">'
    for n, title in enumerate(json.loads((ROOT / '.site/labs.json').read_text(encoding='utf-8')), 1):
        filename = 'index.html' if n == 1 else f't{n}.html'
        body += f'''<a href="{url(page, PYTHON / 'docs' / filename)}"><span class="index">T{n}</span>{title}<span class="lab-open">打开实验</span></a>'''
    body += '</div><aside class="note"><h2>代码与浏览器实验</h2><p>完整 Python 实现包含训练、测试与历史实测输出。浏览器实验使用简化模型、固定参数或单个算子，具体范围见各章说明。</p><p>互动实验需要通过 HTTP 打开。项目 README 提供本地运行方法。</p></aside>'
    write_page(page, 'Python 实现', '', '手写 NumPy 实现，配套中文说明、测试、实测输出与浏览器互动实验。', body, kind='project')
    generated.append(page)
    for folder, name, description, field, _, posts in catalog:
        generated.extend(series_catalog(folder, name, description, field, posts))
    return generated


if __name__ == '__main__':
    print(f'Built {len(build())} reading and publishing pages')
