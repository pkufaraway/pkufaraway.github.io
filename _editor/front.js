import { parseDocument, Document, isMap } from 'yaml';
const dateFmt = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export const today = () => dateFmt.format(new Date());
const scalar = (x) => (['string', 'number', 'boolean'].includes(typeof x) ? String(x) : '');
export function parseSource(src, filename = '') {
  const open = /^\uFEFF?---[ \t]*\n/.exec(src);
  let body = src,
    doc = null,
    value = {},
    warn = '',
    frontLen = 0;
  if (open) {
    const after = src.slice(open[0].length),
      close = /^(?:---|\.\.\.)[ \t]*(?:\n|$)/m.exec(after);
    if (close) {
      frontLen = open[0].length + close.index + close[0].length;
      body = src.slice(frontLen);
      try {
        doc = parseDocument(after.slice(0, close.index), { prettyErrors: false, logLevel: 'silent' });
        if (doc.errors.length || (doc.contents !== null && !isMap(doc.contents))) throw Error('YAML');
        value = doc.toJS({ maxAliasCount: 25 }) || {};
      } catch {
        warn = '文章头部的 YAML 格式有误，请检查缩进、引号和冒号。';
        doc = null;
      }
    } else warn = '文章头部缺少结束行（---），请检查 YAML。';
  }
  let date = scalar(value.date).trim(),
    day = date.match(/^\d{4}-\d{2}-\d{2}/)?.[0] || '';
  if (day && /(?:Z|[+-]\d\d:?\d\d)$/i.test(date)) {
    const stamp = new Date(date.replace(' ', 'T').replace(/\s+([+-])/, '$1'));
    if (!Number.isNaN(+stamp)) day = dateFmt.format(stamp);
  }
  if (!date && doc) day = filename.match(/^\d{4}-\d{2}-\d{2}(?=-)/)?.[0] || '';
  const cat = value.categories ?? value.category;
  const cats = (Array.isArray(cat) ? cat.map(scalar) : scalar(cat).split(/\s+/)).filter(Boolean);
  const title = scalar(value.title).trim(),
    short =
      title ||
      body.match(/^#\s+(.+)$/m)?.[1]?.trim() ||
      filename.replace(/\.[a-z]+$/i, '').replace(/^\d{4}-\d{2}-\d{2}-/, '') ||
      '未命名文章';
  // Jekyll 3.10's YAML_FRONT_MATTER_REGEXP consumes trailing empty
  // lines, but editing the metadata should leave the source untouched.
  const markdown = frontLen ? body.replace(/^(?:[ \t]*\n)+/, '') : body;
  return { src, body, markdown, doc, value, warn, frontLen, day, cats, title, short };
}
export function updateFront(info, title, day, category) {
  const doc = info.doc || new Document({ layout: 'default' });
  if (title !== info.title || !info.doc) {
    // Psych (Jekyll) also treats words such as "yes" as booleans.
    if (title) {
      const name = doc.createNode(title);
      name.type = 'QUOTE_DOUBLE';
      doc.set('title', name);
    } else doc.delete('title');
  }
  if (day !== info.day || !info.doc) {
    if (day) doc.set('date', day);
    else doc.delete('date');
  }
  if (category !== 'keep' && (category !== info.cats.join(' ') || !info.doc)) {
    doc.delete('category');
    if (category) doc.set('categories', category);
    else doc.delete('categories');
  }
  const body = info.body;
  return '---\n' + doc.toString({ lineWidth: 0 }) + '---\n' + (body.startsWith('\n') ? '' : '\n') + body;
}

export function fileName(info, file) {
  // Preserve existing Jekyll slugs, even when the article title differs.
  const original = file.match(/^(\d{4}-\d{2}-\d{2})-(.+)\.(?:md|markdown|mdown|mkd)$/i);
  const day = info.day || original?.[1] || today();
  const label = scalar(info.value.slug) || original?.[2] || info.short;
  const slug =
    Array.from(label.trim().replace(/[^\p{L}\p{M}\p{N}._+-]+/gu, '-'))
      .slice(0, 60)
      .join('')
      .replace(/^[.-]+|[.-]+$/g, '') || 'post';
  return day + '-' + slug + '.md';
}
