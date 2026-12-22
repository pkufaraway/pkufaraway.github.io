import { parseFragment } from 'parse5';

// Parse into plain data, never a live document (even detached images can fetch).
// Construct fresh HTML nodes, copying only the attributes needed by the blog.
const tags = new Set(
  (
    'a abbr address article aside b bdi bdo blockquote br caption cite code col colgroup ' +
    'dd del details dfn div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header ' +
    'hr i img input ins kbd li main mark nav ol p picture pre q rp rt ruby s samp section ' +
    'small span strong sub summary sup table tbody td tfoot th thead time tr u ul var video wbr'
  ).split(' '),
);
const htmlNS = 'http://www.w3.org/1999/xhtml';
const imageType = /^image\/(?:png|jpeg|gif|webp|avif|apng|bmp|x-icon)$/i;
const videoType = /^video\/(?:mp4|webm|ogg|quicktime|x-m4v)$/i;

function pathOf(src) {
  const path = src.trim().split(/[?#]/, 1)[0];
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function attachment(src, media, type) {
  const path = pathOf(src);
  if (!path || /^(?:\/\/|[a-z][\w+.-]*:)|[\\\x00-\x1f]/i.test(path)) return;
  let match = media.get(path) || media.get(src);
  if (!match) {
    const name = path.split('/').pop();
    if (!name) return;
    for (const [key, file] of media) {
      if (key.split('/').pop() !== name) continue;
      if (match && match.url !== file.url) return; // Ambiguous basename
      match = file;
    }
  }
  if (match && type.test(match.type) && match.url.startsWith('data:' + match.type + ';base64,'))
    return match.url;
}

function renderMedia(node, attrs, media) {
  const video = node.tagName === 'video';
  const sources = [
    attrs.src,
    ...node.childNodes
      .filter((n) => n.namespaceURI === htmlNS && n.tagName === 'source')
      .map((n) => n.attrs.find((a) => a.name === 'src')?.value),
  ].filter(Boolean);
  const url = sources.map((src) => attachment(src, media, video ? videoType : imageType)).find(Boolean);
  if (!url) {
    const label = video ? '视频' : '图片';
    const src = sources[0] || '';
    const name =
      attrs.alt || (/^(?:data|blob|javascript):/i.test(src.trim()) ? '' : pathOf(src).split('/').pop());
    const span = document.createElement('span');
    span.className = 'media-placeholder';
    span.textContent = name ? label + ' · ' + name.slice(0, 120) : label;
    span.setAttribute('role', 'img');
    span.setAttribute('aria-label', span.textContent);
    return span;
  }
  const el = document.createElement(node.tagName);
  if (video) {
    el.controls = true;
    el.playsInline = true;
    el.preload = 'metadata';
    const poster = attachment(attrs.poster || '', media, imageType);
    if (poster) el.poster = poster;
  } else {
    el.alt = attrs.alt || '';
  }
  for (const key of ['width', 'height']) {
    if (/^[1-9]\d{0,3}$/.test(attrs[key])) el.setAttribute(key, attrs[key]);
  }
  el.src = url;
  return el;
}

export function safePreview(html, media = new Map()) {
  const fragment = document.createDocumentFragment();
  let blocked = 0;
  function append(parent, node, depth) {
    if (node.nodeName === '#text') return parent.append(node.value);
    if (node.nodeName === '#comment') return;
    const tag = node.tagName;
    if (depth > 128 || node.namespaceURI !== htmlNS || !tags.has(tag)) {
      blocked++;
      return;
    }
    const a = Object.fromEntries(node.attrs.map(({ name, value }) => [name, value]));
    if (tag === 'input' && a.type?.toLowerCase() !== 'checkbox') {
      blocked++;
      return;
    }
    const isMedia = tag === 'img' || tag === 'video';
    const el = isMedia ? renderMedia(node, a, media) : document.createElement(tag);
    if (isMedia && el.localName === 'span') {
      blocked++;
      return parent.append(el);
    }
    for (const key of ['id', 'class', 'title', 'lang', 'aria-label']) {
      if (a[key]) el.setAttribute(key, a[key]);
    }
    if (/^(ltr|rtl|auto)$/.test(a.dir)) el.dir = a.dir;
    if (/^doc-(noteref|endnotes?|backlink)$/.test(a.role)) el.setAttribute('role', a.role);
    if (node.attrs.some((attr) => /^(on|ping$|srcset$|background$)/i.test(attr.name))) blocked++;
    if (a.style) {
      const align = /^\s*text-align\s*:\s*(left|right|center)\s*;?\s*$/i.exec(a.style);
      if (align) el.style.textAlign = align[1].toLowerCase();
      else blocked++;
    }
    if (tag === 'a' && a.href) {
      if (/^#[^\x00-\x1f\x7f]*$/.test(a.href)) {
        el.setAttribute('href', 'about:srcdoc' + a.href);
        if (a.rel === 'footnote') el.rel = 'footnote';
      } else {
        el.setAttribute('role', 'link');
        el.setAttribute('aria-disabled', 'true');
        if (/^(javascript|vbscript|data|blob):/i.test(a.href.replace(/[\s\x00-\x1f]/g, ''))) blocked++;
        else if (!el.title) el.title = a.href;
      }
    } else if (tag === 'input') {
      el.type = 'checkbox';
      el.disabled = true;
      el.defaultChecked = 'checked' in a;
    } else if (tag === 'ol' && /^-?\d{1,9}$/.test(a.start)) {
      el.start = Number(a.start);
    } else if (tag === 'th' || tag === 'td') {
      for (const key of ['rowspan', 'colspan']) {
        if (/^[1-9]\d{0,2}$/.test(a[key])) el.setAttribute(key, a[key]);
      }
    } else if (tag === 'details') {
      el.open = 'open' in a;
    }
    parent.append(el);
    if (!isMedia) for (const child of node.childNodes) append(el, child, depth + 1);
  }
  for (const node of parseFragment(html).childNodes) append(fragment, node, 0);
  return { fragment, blocked };
}
