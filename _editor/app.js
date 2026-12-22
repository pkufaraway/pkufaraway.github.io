import { EditorState } from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLineGutter,
  placeholder,
} from '@codemirror/view';
import {
  history,
  historyKeymap,
  defaultKeymap,
  undo,
  redo,
  undoDepth,
  redoDepth,
  indentWithTab,
} from '@codemirror/commands';
import { searchKeymap } from '@codemirror/search';
import { markdown } from '@codemirror/lang-markdown';
import { yamlFrontmatter } from '@codemirror/lang-yaml';
import { GFM } from '@lezer/markdown';
import { syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import {
  ChevronDown,
  Plus,
  PenLine,
  Columns2,
  BookOpen,
  FolderOpen,
  Copy,
  Download,
  Settings2,
  Link2,
  Maximize2,
  Minimize2,
  CheckCheck,
  Paperclip,
  CircleHelp,
  X,
  Undo2,
  Redo2,
  Bold,
  Italic,
  Strikethrough,
  Quote,
  List,
  ListOrdered,
  Code,
  SquareCode,
  Image,
  Video,
  Table2,
  Trash2,
  Ellipsis,
  TriangleAlert,
  Link2Off,
} from 'lucide';
import { safePreview } from './safe.js';
import { parseSource, updateFront, fileName, today } from './front.js';

const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const el = (tag, cls = '', txt = '') => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (txt) n.textContent = txt;
  return n;
};
const button = (txt, cls, run) => {
  const b = el('button', cls, txt);
  b.type = 'button';
  b.onclick = run;
  return b;
};
const icons = {
  ChevronDown,
  Plus,
  PenLine,
  Columns2,
  BookOpen,
  FolderOpen,
  Copy,
  Download,
  Settings2,
  Link2,
  Maximize2,
  Minimize2,
  CheckCheck,
  Paperclip,
  CircleHelp,
  X,
  Undo2,
  Redo2,
  Bold,
  Italic,
  Strikethrough,
  Quote,
  List,
  ListOrdered,
  Code,
  SquareCode,
  Image,
  Video,
  Table2,
  Trash2,
  Ellipsis,
  TriangleAlert,
  Link2Off,
};
function icon(name) {
  const make = (tag, attrs) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  const svg = make('svg', {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });
  for (const [tag, attrs] of icons[name]) svg.append(make(tag, attrs));
  return svg;
}
function iconBtn(name, txt, run) {
  const b = button('', 'icon', run);
  b.title = txt;
  b.setAttribute('aria-label', txt);
  b.append(icon(name));
  return b;
}
function hydrate() {
  for (const i of $$('i[data-i]')) i.replaceWith(icon(i.dataset.i));
}
hydrate();
let toastTimer;
function toast(msg) {
  const n = $('#toast');
  n.textContent = msg;
  n.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (n.hidden = true), 2900);
}
const modal = $('#modal'),
  modalBody = $('#modalBody'),
  close = () => modal.close();
modal.setAttribute('aria-labelledby', 'modalTitle');
$('#close').onclick = close;
function dialog(title, markup = '') {
  $('#modalTitle').textContent = title;
  modalBody.innerHTML = markup; // trusted application strings only
  hydrate();
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
const key = 'faraway.editor.drafts.v1',
  uid = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
const draft = (src, file = '') => ({ id: uid(), src, file, modified: Date.now() });
let saved,
  active,
  list,
  persistTimer,
  knownStore,
  storageIssue = false;
try {
  knownStore = localStorage.getItem(key);
  saved = JSON.parse(knownStore);
} catch {
  storageIssue = true;
}
list = Array.isArray(saved?.list)
  ? saved.list.filter(
      (d) => typeof d?.src === 'string' && typeof d.file === 'string' && typeof d.id === 'string',
    )
  : [];
if (!list.length) list.push(draft(''));
active = list.find((d) => d.id === saved?.id) || list[0];
let info = parseSource(active.src, active.file);
function status(msg, warning = false) {
  if ($('#persist').classList.contains('problem') !== warning)
    $('#persist svg').replaceWith(icon(warning ? 'TriangleAlert' : 'CheckCheck'));
  $('#persist').classList.toggle('problem', warning);
  $('#persist span').textContent = msg;
}
function persist() {
  clearTimeout(persistTimer);
  try {
    if (storageIssue || localStorage.getItem(key) !== knownStore) throw Error();
    const next = JSON.stringify({ list, id: active.id });
    localStorage.setItem(key, next);
    knownStore = next;
    status('已保存到本机');
  } catch {
    status('未保存，请下载', true);
  }
}
window.addEventListener('storage', (e) => {
  if (e.key === key && e.newValue !== knownStore) {
    status('其他窗口已更改，请下载', true);
    toast('草稿已在其他窗口更改。请先下载当前文章，再刷新页面。');
  }
});
window.addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) persist();
});
const media = new Map(),
  scroll = $('#scroll'),
  frameTemplate = $('#paper');
let paper;
frameTemplate.remove();
// The sandbox has no access to this origin or to localStorage. Its height
// cannot be read by the parent. Measure inert text and block geometry only,
// without navigation, source attributes, or user HTML in the parent document.
const measure = $('#measure').attachShadow({ mode: 'closed' }),
  ruler = el('div', 'post');
// Read the fixed blog and editor styles once. Frame updates should not have
// to race stylesheets or wait on another network request while typing.
let sheet;
Promise.all(
  [frameTemplate.dataset.styles, 'post.css', 'fonts.css'].map(async (href) => {
    const response = await fetch(href, { mode: 'same-origin' });
    if (!response.ok || !response.headers.get('content-type')?.includes('text/css')) throw Error();
    return response.text();
  }),
)
  .then((parts) => {
    sheet = parts.join('\n');
    const style = el('style', '', sheet);
    measure.prepend(style);
    display();
  })
  .catch(() => {
    sheet = '';
    toast('未能加载预览样式，请刷新页面。');
    display();
  });
measure.append(ruler);
const article = el('div', 'post');
function measureText(node) {
  if (node.nodeType === Node.TEXT_NODE) return node.cloneNode();
  const tag = node.localName;
  if (tag === 'img' || tag === 'video') return el('span', 'media-placeholder', node.alt || '本地素材');
  const box = el(['a', 'input', 'details', 'summary'].includes(tag) ? 'span' : tag);
  for (const key of ['colspan', 'rowspan'])
    if (node.hasAttribute(key)) box.setAttribute(key, node.getAttribute(key));
  if (tag === 'div' && node.classList.contains('table-scroll')) box.className = 'table-scroll';
  if (tag === 'header' && node.classList.contains('reading-head')) box.className = 'reading-head';
  if (tag === 'div' && node.classList.contains('reading-meta')) box.className = 'reading-meta';
  for (const child of node.childNodes) box.append(measureText(child));
  return box;
}
function display() {
  if (sheet === undefined || $('#work').dataset.view === 'edit') return;
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  // Mount a fresh opaque frame in a visible pane. Only allowlisted nodes are
  // serialized. The CSS is trusted, local and independent of the draft.
  const frame = frameTemplate.cloneNode(false);
  frame.srcdoc = `<!doctype html><html lang="zh-CN" data-render="${applied}" data-theme="${theme}">
    <head><meta charset="utf-8"><meta name="referrer" content="no-referrer">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:; media-src data:; base-uri 'none'; form-action 'none'">
    <style>${sheet}</style></head><body>${article.outerHTML}</body></html>`;
  if (paper?.isConnected) paper.replaceWith(frame);
  else $('#page').append(frame);
  paper = frame;
}
new MutationObserver(display).observe(document.documentElement, { attributeFilter: ['data-theme'] });
let seq = 0,
  lastHTML = '',
  applied = -1;
function paint(html, id) {
  if (id !== seq) return;
  const { fragment, blocked } = safePreview(html, media),
    nodes = [];
  lastHTML = html;
  applied = id;
  if (info.doc && (info.title || info.day || info.cats.length)) {
    const head = el('header', 'reading-head'),
      meta = el('div', 'reading-meta');
    if (info.title) head.append(el('h1', '', info.title));
    if (info.day) {
      const time = el('time', '', info.day);
      time.dateTime = info.day;
      meta.append(time);
    }
    for (const category of ['Life', 'Tech', 'Unknown']) {
      if (info.cats.some((c) => c.toLowerCase() === category.toLowerCase()))
        meta.append((meta.childNodes.length ? ' · ' : '') + category);
    }
    if (meta.childNodes.length) head.append(meta);
    nodes.push(head);
  }
  for (const table of fragment.querySelectorAll('table')) {
    const wrap = el('div', 'table-scroll');
    table.replaceWith(wrap);
    wrap.append(table);
  }
  if (!nodes.length && !fragment.textContent.trim() && !fragment.querySelector('*'))
    nodes.push(el('p', 'empty', '写下第一段后，这里会实时显示正文。'));
  const liquid = /{[%{]/.test(info.markdown);
  const hints = [
    info.warn,
    liquid ? '预览不执行 Liquid 或 Jekyll 插件。' : '',
    blocked ? '已拦截外部资源或不安全内容。可通过「素材」关联本地图片和视频。' : '',
  ].filter(Boolean);
  $('#notes').hidden = !hints.length;
  $('#notes').textContent = hints.join(' ');
  article.replaceChildren(...nodes, fragment);
  ruler.replaceChildren(...Array.from(article.childNodes, measureText));
  display();
}
let worker,
  ready = false,
  renderTimer,
  startTimer,
  jobTimer,
  inFlight = null,
  reason = '';
function badge(state, label) {
  $('#engine').dataset.state = state;
  $('#engineName').textContent = label;
}
function light() {
  try {
    paint(window.renderFallback(info.markdown), seq);
  } catch {
    article.textContent = '暂时无法预览，请检查 Markdown 格式。';
    display();
  }
}
function fallback(why) {
  clearTimeout(startTimer);
  clearTimeout(jobTimer);
  worker?.terminate();
  worker = null;
  ready = false;
  inFlight = null;
  reason = why;
  badge('fallback', '轻量预览');
  light();
}
function render() {
  if ($('#work').dataset.view === 'edit') return;
  if (!ready) {
    if (!worker && !reason && info.markdown.trim()) boot();
    light();
    return;
  }
  if (inFlight !== null) return;
  inFlight = seq;
  jobTimer = setTimeout(() => fallback('本次渲染超时'), 12000);
  worker.postMessage({ id: seq, markdown: info.markdown });
}
function boot() {
  if (worker) worker.terminate();
  clearTimeout(jobTimer);
  clearTimeout(startTimer);
  inFlight = null;
  ready = false;
  badge('busy', '引擎加载中');
  reason = '';
  try {
    const w = (worker = new Worker(new URL('engine/worker.js', document.baseURI)));
    startTimer = setTimeout(() => fallback('引擎加载超时'), 45000);
    w.onerror = () => {
      if (worker === w) fallback('本地引擎未能启动');
    };
    w.onmessage = ({ data }) => {
      if (worker !== w) return;
      if (data.type === 'ready') {
        ready = true;
        clearTimeout(startTimer);
        badge('ready', 'Kramdown · GFM');
        render();
        return;
      }
      if (data.type === 'error') {
        fallback('浏览器未能加载 Ruby 引擎');
        return;
      }
      if (data.id !== inFlight) return;
      clearTimeout(jobTimer);
      inFlight = null;
      if (data.id !== seq) {
        render();
        return;
      }
      if (data.error) {
        badge('fallback', '轻量预览');
        reason = '当前段落未能完成渲染';
        light();
        return;
      }
      badge('ready', 'Kramdown · GFM');
      paint(data.html, data.id);
    };
  } catch {
    fallback('浏览器不支持本地引擎');
  }
}
function recount() {
  $('#docName').textContent = info.short;
  const count = (
    info.body
      .replace(/!\[.*?\]\(.*?\)|\]\([^)]+\)/g, ' ')
      .match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{Script=Latin}\p{N}]+/gu) || []
  ).length;
  $('#words').textContent = count.toLocaleString('zh-CN') + ' 字';
  $('#time').textContent = '约 ' + Math.max(1, Math.ceil(count / 350)) + ' 分钟阅读';
}
const color = HighlightStyle.define([
  { tag: [t.heading], fontWeight: '700', color: 'var(--heading)' },
  { tag: [t.propertyName, t.tagName, t.keyword], color: 'var(--key)', fontWeight: '600' },
  { tag: [t.number, t.bool, t.literal, t.attributeValue], color: 'var(--value)' },
  { tag: [t.processingInstruction, t.meta, t.contentSeparator], color: 'var(--muted)' },
  { tag: [t.link, t.url], color: 'var(--link)' },
  { tag: t.strong, fontWeight: 'bold', color: 'var(--heading)' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.monospace, color: 'var(--value)' },
  { tag: t.quote, color: 'var(--muted)', fontStyle: 'italic' },
  { tag: t.comment, color: 'var(--muted)' },
]);
const undoB = iconBtn('Undo2', '撤销', () => {
    undo(view);
    view.focus();
  }),
  redoB = iconBtn('Redo2', '重做', () => {
    redo(view);
    view.focus();
  });
function cursor(state) {
  const sel = state.selection.main,
    line = state.doc.lineAt(sel.head);
  $('#position').textContent = sel.empty
    ? '行 ' + line.number + '，列 ' + (sel.head - line.from + 1)
    : '已选 ' + (sel.to - sel.from) + ' 字';
  undoB.disabled = !undoDepth(state);
  redoB.disabled = !redoDepth(state);
}
function change(update) {
  if (update.docChanged) {
    active.src = update.state.doc.toString();
    active.modified = Date.now();
    seq++;
    info = parseSource(active.src, active.file);
    recount();
    status('正在保存…');
    clearTimeout(persistTimer);
    persistTimer = setTimeout(persist, 260);
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 130);
  }
  if (update.docChanged || update.selectionSet) cursor(update.state);
}
const extensions = [
  lineNumbers(),
  highlightActiveLineGutter(),
  history(),
  EditorView.lineWrapping,
  placeholder('写下第一段，或导入 Markdown 文件…'),
  EditorView.contentAttributes.of({
    'aria-label': 'Markdown 源文',
    spellcheck: 'false',
    autocorrect: 'off',
    autocapitalize: 'off',
    translate: 'no',
  }),
  EditorView.editable.of(true),
  yamlFrontmatter({ content: markdown({ extensions: [GFM] }) }),
  syntaxHighlighting(color),
  keymap.of([
    { key: 'Mod-b', run: () => wrap('**', '粗体') },
    { key: 'Mod-i', run: () => wrap('*', '斜体') },
    {
      key: 'Mod-k',
      run: () => {
        link();
        return true;
      },
    },
    ...defaultKeymap,
    ...historyKeymap,
    ...searchKeymap,
    indentWithTab,
  ]),
  EditorView.updateListener.of(change),
];
const makeState = () => EditorState.create({ doc: active.src, extensions });
const view = new EditorView({ parent: $('#editor'), state: makeState() });
const mobile = matchMedia('(max-width:759px)');
let desktop = 'split',
  phone = 'edit';
function setMode(mode) {
  if (mobile.matches) phone = mode === 'split' ? 'edit' : mode;
  else desktop = mode;
  const next = mobile.matches ? phone : desktop;
  $('#work').dataset.view = next;
  for (const b of $$('[data-mode]')) b.setAttribute('aria-pressed', b.dataset.mode === next);
  const label = next === 'preview' ? '恢复分栏' : '展开预览';
  $('#widen').title = label;
  $('#widen').setAttribute('aria-label', label);
  $('#widen').replaceChildren(icon(next === 'preview' ? 'Minimize2' : 'Maximize2'));
  view.requestMeasure();
  if (next === 'edit') paper?.remove();
  else {
    if (!paper?.isConnected && applied === seq && !ready) display();
    if (applied !== seq || ready) render();
  }
}
mobile.addEventListener('change', () => setMode(mobile.matches ? phone : desktop));
for (const b of $$('[data-mode]')) b.onclick = () => setMode(b.dataset.mode);
$('#widen').onclick = () => setMode(desktop === 'preview' ? 'split' : 'preview');
const splitter = $('#splitter');
function splitAt(n) {
  const pct = Math.max(30, Math.min(70, Math.round(n)));
  splitter.setAttribute('aria-valuenow', pct);
  $('#work').style.setProperty('--column', pct + '%');
}
splitter.onpointerdown = (ev) => {
  splitter.setPointerCapture(ev.pointerId);
  ev.preventDefault();
};
splitter.onpointermove = (ev) => {
  if (splitter.hasPointerCapture(ev.pointerId)) splitAt((100 * ev.clientX) / innerWidth);
};
splitter.ondblclick = () => splitAt(50);
splitter.onkeydown = (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    splitAt(Number(splitter.getAttribute('aria-valuenow')) + (e.key === 'ArrowLeft' ? -2 : 2));
    e.preventDefault();
  }
};
let sync = true;
$('#sync').onclick = () => {
  sync = !sync;
  $('#sync').setAttribute('aria-pressed', sync);
  $('#sync svg').replaceWith(icon(sync ? 'Link2' : 'Link2Off'));
  toast(sync ? '已开启同步滚动' : '已关闭同步滚动');
};
let driven = null,
  scrollIdle;
for (const [a, b] of [
  [scroll, view.scrollDOM],
  [view.scrollDOM, scroll],
]) {
  a.addEventListener(
    'scroll',
    () => {
      if (driven === a || !sync || $('#work').dataset.view !== 'split') return;
      const height = a.scrollHeight - a.clientHeight;
      if (height <= 0) return;
      const target = (a.scrollTop / height) * (b.scrollHeight - b.clientHeight);
      if (Math.abs(target - b.scrollTop) < 1) return;
      driven = b;
      b.scrollTop = target;
      clearTimeout(scrollIdle);
      scrollIdle = setTimeout(() => (driven = null), 65);
    },
    { passive: true },
  );
  for (const type of ['wheel', 'touchstart', 'pointerdown'])
    a.addEventListener(type, () => (driven = null), { passive: true });
}
function activate(d) {
  close();
  active = d;
  if (!list.includes(d)) list.unshift(d);
  info = parseSource(d.src, d.file);
  seq++;
  clearTimeout(renderTimer);
  view.setState(makeState());
  cursor(view.state);
  recount();
  view.scrollDOM.scrollTop = 0;
  scroll.scrollTop = 0;
  article.replaceChildren();
  persist();
  render();
  if ($('#work').dataset.view === 'preview') setMode(mobile.matches ? 'edit' : 'split');
}
function download(url, name) {
  const a = el('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
}
function exportDoc() {
  const url = URL.createObjectURL(new Blob([active.src], { type: 'text/markdown;charset=utf-8' }));
  download(url, fileName(info, active.file));
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
$('#download').onclick = exportDoc;
$('#copy').onclick = async () => {
  const src = active.src;
  try {
    await navigator.clipboard.writeText(src);
    toast('已复制完整 Markdown');
    return;
  } catch {}
  const temp = el('textarea');
  temp.value = src;
  temp.style.position = 'fixed';
  temp.style.top = '-999px';
  document.body.append(temp);
  temp.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {}
  temp.remove();
  if (ok) toast('已复制完整 Markdown');
  else {
    dialog(
      '复制 Markdown',
      '<p>浏览器未允许自动复制。请复制下方选中的文章。</p><textarea aria-label="完整文章" readonly rows="9"></textarea>',
    );
    const area = $('#modal textarea');
    area.value = src;
    area.focus();
    area.select();
  }
};
function readFile(file) {
  if (!file) return;
  if (!/\.(md|markdown|mdown|mkd|txt)$/i.test(file.name)) {
    toast('请选择 Markdown 或纯文本文件');
    return;
  }
  if (file.size > 1500000) {
    toast('文件过大，请选择 1.5 MB 以内的文章');
    return;
  }
  file
    .text()
    .then((s) => {
      activate(draft(s.replace(/\r\n?/g, '\n'), file.name));
      toast('已导入为新草稿');
    })
    .catch(() => toast('无法读取这个文件'));
}
$('#import').onclick = () => $('#mdFile').click();
$('#mdFile').onchange = (e) => {
  readFile(e.target.files[0]);
  e.target.value = '';
};
window.addEventListener('dragover', (ev) => {
  if (ev.dataTransfer?.types.includes('Files')) ev.preventDefault();
});
window.addEventListener(
  'drop',
  (ev) => {
    if (!ev.dataTransfer?.files.length) return;
    ev.preventDefault();
    ev.stopPropagation();
    const files = [...ev.dataTransfer.files];
    if (files.some((f) => /^(image|video)\//.test(f.type))) attach(files, false);
    else readFile(files[0]);
  },
  true,
);
function newArticle() {
  metaDialog(true);
}
$('[data-do="new"]').onclick = newArticle;
$('#drafts').onclick = showDrafts;
function showDrafts() {
  dialog(
    '本机草稿',
    '<div id="draftList"></div><p class="subtle">草稿只保存在此浏览器。清除网站数据或使用隐私窗口可能导致草稿丢失，重要文章请及时下载。</p><div class="modal-actions"><button id="newDoc" class="primary">新建文章</button></div>',
  );
  $('#newDoc').onclick = newArticle;
  for (const d of [...list].sort((a, b) => b.modified - a.modified)) {
    const row = el('div', 'entry' + (active === d ? ' current' : ''));
    const name = parseSource(d.src, d.file).short;
    const choice = button('', 'choose', () => activate(d));
    choice.append(
      el('span', '', name),
      el(
        'small',
        '',
        (active === d ? '正在编辑 · ' : '') +
          new Date(d.modified).toLocaleString('zh-CN', { hour12: false }),
      ),
    );
    const trash = iconBtn('Trash2', '删除草稿', () => {
      dialog(
        '删除这篇草稿？',
        '<p id="deleteName"></p><p class="subtle">删除后无法恢复，已下载到本机的文件不受影响。</p><div class="modal-actions"><button class="secondary" id="keep">取消</button><button class="danger" id="remove">确认删除</button></div>',
      );
      $('#deleteName').textContent = name;
      $('#keep').onclick = showDrafts;
      $('#remove').onclick = () => {
        list = list.filter((item) => item !== d);
        if (active === d) activate(list[0] || draft(''));
        else {
          persist();
          showDrafts();
        }
      };
    });
    row.append(choice, trash);
    $('#draftList').append(row);
  }
}
$('#meta').onclick = () => metaDialog(false);
function metaDialog(fresh) {
  const original = fresh ? parseSource('') : info;
  if (original.warn) {
    dialog(
      '文章设置',
      '<p class="hint">请先修复编辑区顶部的 YAML，再修改文章设置。原文将完整保留。</p>',
    );
    return;
  }
  dialog(
    fresh ? '新建文章' : '文章设置',
    '<form id="metaForm"><label>标题<input id="title" placeholder="未命名文章" autocomplete="off"></label><div class="row"><label>文章日期<input type="date" id="day"></label><label>分类<div class="choice"><select id="category"><option value="life">Life</option><option value="tech">Tech</option><option value="unknown">Unknown</option><option value="">不分类</option></select><i data-i="ChevronDown"></i></div></label></div><p class="subtle">写入 Jekyll 文章头部，正文保持原样。下载文件名按日期和标题生成。已有文章保留原文件名中的短名。</p><div class="modal-actions"><button type="button" id="cancel" class="secondary">取消</button><button type="submit" class="primary">' +
      (fresh ? '开始写作' : '保存设置') +
      '</button></div></form>',
  );
  $('#cancel').onclick = close;
  if (fresh) {
    const plain = button('纯 Markdown', 'secondary', () => {
      activate(draft(''));
      view.focus();
    });
    $('#cancel').after(plain);
  }
  const cat = $('#category'),
    category = original.cats.join(' '),
    day = $('#day'),
    title = $('#title');
  if (![...cat.options].some((opt) => opt.value === category))
    cat.add(new Option('保留现有分类', 'keep'));
  cat.value = fresh
    ? 'life'
    : [...cat.options].some((opt) => opt.value === category)
      ? category
      : 'keep';
  day.value = original.day || (original.doc ? '' : today());
  title.value = original.title;
  title.focus();
  $('#metaForm').onsubmit = (ev) => {
    ev.preventDefault();
    const titleText = title.value.trim();
    if (
      !fresh &&
      original.doc &&
      titleText === original.title &&
      day.value === original.day &&
      (cat.value === category || cat.value === 'keep')
    ) {
      close();
      return;
    }
    const src = updateFront(original, titleText, day.value, cat.value);
    if (fresh) activate(draft(src));
    else {
      close();
      view.dispatch({
        changes: {
          from: 0,
          to: original.frontLen,
          insert: src.slice(0, src.length - original.body.length),
        },
        scrollIntoView: true,
      });
    }
    if (fresh) {
      view.dispatch({ selection: { anchor: view.state.doc.length }, scrollIntoView: true });
      view.focus();
    }
  };
}
function insert(
  text,
  start = text.length,
  end = start,
  from = view.state.selection.main.from,
  to = view.state.selection.main.to,
) {
  if ($('#work').dataset.view === 'preview') setMode(mobile.matches ? 'edit' : 'split');
  view.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: from + start, head: from + end },
    scrollIntoView: true,
    userEvent: 'input',
  });
  view.focus();
  return true;
}
function wrap(mark, filler) {
  const { from, to } = view.state.selection.main,
    doc = view.state.doc,
    m = mark.length,
    content = doc.sliceString(from, to);
  if (from >= m && doc.sliceString(from - m, from) === mark && doc.sliceString(to, to + m) === mark)
    return insert(content, 0, content.length, from - m, to + m);
  if (content.length >= 2 * m && content.startsWith(mark) && content.endsWith(mark))
    return insert(content.slice(m, -m), 0, content.length - 2 * m);
  const val = content || filler;
  return insert(mark + val + mark, m, m + val.length);
}
function prefix(type, level) {
  const { from, to } = view.state.selection.main,
    doc = view.state.doc;
  const first = doc.lineAt(from),
    last = doc.lineAt(to > from && doc.lineAt(to).from === to ? to - 1 : to);
  const lines = doc.sliceString(first.from, last.to).split('\n');
  const exp = { head: /^#{1,6}\s+/, quote: /^>\s?/, list: /^[-+*]\s+/, num: /^\d+\.\s+/ }[type];
  const remove = type !== 'head' && lines.every((l) => exp.test(l));
  const val = lines
    .map(
      (s, i) =>
        (remove
          ? ''
          : { head: level ? '#'.repeat(level) + ' ' : '', quote: '> ', list: '- ', num: i + 1 + '. ' }[
              type
            ]) + s.replace(exp, ''),
    )
    .join('\n');
  return insert(val, from === to ? val.length : 0, val.length, first.from, last.to);
}
const menu = $('#popover');
function openMenu(owner, entries) {
  if (!menu.hidden && menu.owner === owner) {
    menu.hidden = true;
    return;
  }
  menu.owner = owner;
  const box = owner.getBoundingClientRect();
  menu.style.left = Math.max(5, Math.min(box.left, innerWidth - 160)) + 'px';
  menu.style.top = box.bottom + 4 + 'px';
  menu.hidden = false;
  menu.replaceChildren(...entries);
  menu.firstElementChild?.focus();
}
function headings(ev) {
  openMenu(
    ev.currentTarget,
    ['正文', '一级标题', '二级标题', '三级标题', '四级标题', '五级标题', '六级标题'].map((label, i) =>
      button((i ? 'H' + i + '　' : '') + label, '', () => {
        menu.hidden = true;
        prefix('head', i);
      }),
    ),
  );
}
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#popover,.heading,#moreTools')) menu.hidden = true;
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !menu.hidden) {
    menu.hidden = true;
    view.focus();
  }
  if (!modal.open && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    exportDoc();
  }
});
function selected() {
  const { from, to } = view.state.selection.main;
  return view.state.doc.sliceString(from, to);
}
function link(kind = 'link') {
  const image = kind === 'image',
    video = kind === 'video',
    file = image || video;
  dialog(
    image ? '插入图片' : video ? '插入视频' : '插入链接',
    '<form id="linkForm">' +
      (video
        ? ''
        : '<label>' +
          (image ? '图片说明' : '链接文字') +
          '<input id="caption" autocomplete="off"></label>') +
      '<label>' +
      (file ? '文件路径或网址' : '链接地址') +
      '<input required id="url" autocomplete="off" placeholder="' +
      (image ? '/assets/img/photo.png' : video ? '/assets/video/movie.mp4' : 'https://') +
      '"></label>' +
      (file ? '<p class="subtle">仅预览本次打开的本地素材。外部地址会保留在原文中。</p>' : '') +
      '<div class="modal-actions">' +
      (file
        ? '<button class="secondary" type="button" id="local">选择本地文件</button>'
        : '<button class="secondary" type="button" id="cancel">取消</button>') +
      '<button class="primary" type="submit">插入</button></div></form>',
  );
  if (!video) $('#caption').value = selected();
  if (file) $('#local').onclick = () => pick(kind);
  else $('#cancel').onclick = close;
  $('#url').focus();
  $('#linkForm').onsubmit = (e) => {
    e.preventDefault();
    const url = $('#url').value.trim(),
      caption = $('#caption')?.value.trim() || '';
    if (!url) return;
    close();
    insert(mediaText(kind, url, caption));
  };
}
function mediaText(kind, path, caption) {
  const url = path.replace(/[\s<>"()]/gu, (c) =>
    encodeURIComponent(c).replace(/\(/g, '%28').replace(/\)/g, '%29'),
  );
  if (kind === 'video')
    return (
      '<video controls playsinline preload="metadata" src="' + url.replace(/&/g, '&amp;') + '"></video>'
    );
  return (
    (kind === 'image' ? '!' : '') +
    '[' +
    (caption || (kind === 'link' ? url : '')).replace(/[[\]\\]/g, '\\$&') +
    '](' +
    url +
    ')'
  );
}
let pending = '';
const imgTypes = 'image/png,image/jpeg,image/gif,image/webp,image/avif',
  vidTypes = 'video/mp4,video/ogg,video/webm,video/quicktime';
function pick(kind = '') {
  pending = kind;
  const input = $('#attachment');
  input.accept = kind === 'image' ? imgTypes : kind === 'video' ? vidTypes : imgTypes + ',' + vidTypes;
  input.multiple = !kind;
  input.click();
}
$('#attachment').onchange = (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  if (files.length) attach(files, pending);
};
// Opaque frames cannot read the parent's blob URLs. Only convert local files
// selected by the user, and keep the data URL out of drafts and downloads.
function readMedia(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
async function attach(files, kind) {
  const owner = active;
  let count = 0;
  for (const f of files) {
    if (!(imgTypes + ',' + vidTypes).split(',').includes(f.type)) continue;
    const video = f.type.startsWith('video/'),
      path = (video ? '/assets/video/' : '/assets/img/') + f.name;
    if (kind && (kind === 'video') !== video) continue;
    if (f.size > 8 * 1024 * 1024) {
      toast('本地预览支持 8 MB 以内的素材，较大的文件请直接插入路径。');
      return;
    }
    let url;
    try {
      url = await readMedia(f);
    } catch {
      toast('无法读取这个素材');
      return;
    }
    if (active !== owner) return;
    media.set(path, { type: f.type, url });
    count++;
    if (kind) {
      const cap = $('#caption')?.value.trim() || f.name;
      close();
      insert(mediaText(kind, encodeURI(path).replace(/#/g, '%23').replace(/\?/g, '%3F'), cap));
      break;
    }
  }
  if (applied === seq) paint(lastHTML, seq);
  if (modal.open && $('#mediaList')) showMedia();
  if (count) toast('已关联 ' + count + ' 个本地文件，仅本次打开有效');
  else {
    close();
    toast('请选择支持的图片或视频文件');
  }
}
function showMedia() {
  dialog(
    '本地素材',
    '<p class="hint">每个本地素材限 8 MB。仅在当前页面预览。重新打开时，请再次选择同名文件。导出的 Markdown 只保留路径，发布时请把素材放到博客对应目录。</p><div id="mediaList"></div><div class="modal-actions"><button class="primary" id="mediaPick">选择图片或视频</button></div>',
  );
  $('#mediaPick').onclick = () => pick();
  for (const [path, entry] of media) {
    const name = path.split('/').pop(),
      row = el('div', 'entry');
    const choose = button('', 'choose', () => {
      close();
      insert(
        mediaText(
          entry.type.startsWith('image/') ? 'image' : 'video',
          encodeURI(path).replace(/#/g, '%23').replace(/\?/g, '%3F'),
          name,
        ),
      );
    });
    choose.append(el('span', '', name), el('small', '', path + ' · 点击插入'));
    row.append(
      choose,
      iconBtn('Download', '下载素材', () => download(entry.url, name)),
    );
    row.append(
      iconBtn('X', '取消关联', () => {
        media.delete(path);
        showMedia();
        if (applied === seq) paint(lastHTML, seq);
      }),
    );
    $('#mediaList').append(row);
  }
}
$('#files').onclick = showMedia;
const tools = $('#tools'),
  divider = () => el('span', 'separator'),
  heading = button('H', 'heading', headings);
heading.title = '标题级别';
heading.setAttribute('aria-label', heading.title);
heading.append(icon('ChevronDown'));
tools.append(
  undoB,
  redoB,
  divider(),
  heading,
  iconBtn('Bold', '粗体', () => wrap('**', '粗体')),
  iconBtn('Italic', '斜体', () => wrap('*', '斜体')),
  iconBtn('Strikethrough', '删除线', () => wrap('~~', '删除线')),
  divider(),
  iconBtn('Quote', '引用', () => prefix('quote')),
  iconBtn('List', '无序列表', () => prefix('list')),
  iconBtn('ListOrdered', '有序列表', () => prefix('num')),
  divider(),
  iconBtn('Code', '行内代码', () => wrap('`', '代码')),
  iconBtn('SquareCode', '代码块', () => {
    const val = selected() || '代码';
    insert('\n```\n' + val + '\n```\n', 5, 5 + val.length);
  }),
  iconBtn('Link2', '插入链接', () => link()),
  iconBtn('Image', '插入图片', () => link('image')),
  iconBtn('Video', '插入视频', () => link('video')),
  iconBtn('Table2', '插入表格', () =>
    insert('\n| 项目 | 说明 |\n| --- | --- |\n| 示例 | 内容 |\n', 3, 5),
  ),
);
const more = iconBtn('Ellipsis', '更多编辑工具', (ev) => {
  const entries = [...tools.querySelectorAll('button')]
    .filter((b) => getComputedStyle(b).display === 'none')
    .map((b) => {
      const option = button(b.title, '', () => {
        menu.hidden = true;
        b.click();
      });
      option.prepend(b.querySelector('svg').cloneNode(true));
      return option;
    });
  if (entries.length) openMenu(ev.currentTarget, entries);
});
more.id = 'moreTools';
tools.after(more);
window.addEventListener('resize', () => (menu.hidden = true));
$('#engine').onclick = () => {
  const fallbackNow = $('#engine').dataset.state === 'fallback';
  dialog(
    '博客渲染方式',
    (fallbackNow ? '<p class="hint" id="reason"></p>' : '') +
      '<p>正文使用与博客相同的 Kramdown 2.4.0、GFM 1.1.0 和 Rouge 3.30.0，通过 Ruby WebAssembly 在本机运行。正文沿用博客样式和本地字体。</p>' +
      '<p>加载中或引擎不可用时，轻量预览使用 Markdown-it，语法细节和代码高亮可能不同。</p>' +
      '<p>这里单独解析 YAML 头部，不运行 Liquid、Jekyll 插件或草稿中的脚本。预览会过滤不安全的 HTML，禁用外部跳转和远程媒体。下载保留完整原文。</p>' +
      (fallbackNow
        ? '<div class="modal-actions"><button class="primary" id="retry">重新加载引擎</button></div>'
        : ''),
  );
  if (fallbackNow) {
    $('#reason').textContent = reason + '，当前使用轻量预览。';
    $('#retry').onclick = () => {
      close();
      boot();
    };
  }
};
$('#help').onclick = () => {
  const mod = /mac|iphone|ipad/i.test(navigator.platform) ? '⌘' : 'Ctrl';
  dialog(
    '写作台使用说明',
    '<p>点击左上角的文章名切换草稿，用加号新建文章。文章设置可以修改标题、日期和分类，导入会另存为一篇新草稿。</p><p>草稿保存在本机浏览器的本站存储中，未加密，不会上传或同步。请下载 .md 文件备份。图片和视频可用「素材」关联，每次打开需要重新选择。</p><p>预览不运行 Liquid 和 Jekyll 插件。点击预览栏的引擎名称可以查看详情。</p><div class="shortcuts">' +
      [
        ['粗体', 'B'],
        ['斜体', 'I'],
        ['插入链接', 'K'],
        ['查找', 'F'],
        ['撤销', 'Z'],
        ['下载 Markdown', 'S'],
      ]
        .map(([name, k]) => '<span>' + name + '</span><kbd>' + mod + ' + ' + k + '</kbd>')
        .join('') +
      '</div>',
  );
};
cursor(view.state);
recount();
badge('idle', '渲染说明');
setMode(mobile.matches ? phone : desktop);
