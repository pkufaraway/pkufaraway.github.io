import MarkdownIt from 'markdown-it';
import footnotes from 'markdown-it-footnote';
import deflist from 'markdown-it-deflist';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import ruby from 'highlight.js/lib/languages/ruby';
import json from 'highlight.js/lib/languages/json';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import java from 'highlight.js/lib/languages/java';
import scala from 'highlight.js/lib/languages/scala';
import go from 'highlight.js/lib/languages/go';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import yaml from 'highlight.js/lib/languages/yaml';
import xml from 'highlight.js/lib/languages/xml';
import css from 'highlight.js/lib/languages/css';
import plaintext from 'highlight.js/lib/languages/plaintext';
for (const [name, lang] of Object.entries({
  javascript,
  typescript,
  python,
  ruby,
  json,
  bash,
  c,
  cpp,
  java,
  scala,
  go,
  rust,
  sql,
  yaml,
  xml,
  css,
  plaintext,
})) {
  hljs.registerLanguage(name, lang);
}
const md = new MarkdownIt({
  html: true,
  xhtmlOut: true,
  linkify: false,
  typographer: false,
  breaks: false,
})
  .use(footnotes)
  .use(deflist)
  .disable('footnote_inline');
const escape = md.utils.escapeHtml;
const rules = md.renderer.rules;
const names = new Map(
  Object.entries({
    keyword: 'k',
    built_in: 'nb',
    type: 'kt',
    literal: 'kc',
    number: 'mi',
    operator: 'o',
    punctuation: 'p',
    property: 'nx',
    regexp: 'sr',
    string: 's',
    char: 'sc',
    subst: 'si',
    symbol: 'ss',
    variable: 'nv',
    title: 'nf',
    'title class_': 'nc',
    params: 'n',
    comment: 'c1',
    doctag: 'cs',
    meta: 'cp',
    tag: 'nt',
    name: 'nt',
    attr: 'na',
    attribute: 'na',
    selector: 'nt',
    addition: 'gi',
    deletion: 'gd',
  }),
);
function codeblock(tokens, i) {
  const t = tokens[i],
    info = t.info.trim().split(/[?\s]/)[0] || 'plaintext';
  const lang = /^[\w+.-]{1,50}$/.test(info) ? info : 'plaintext';
  if (!hljs.getLanguage(lang))
    return '<pre><code class="language-' + lang + '">' + escape(t.content) + '</code></pre>\n';
  const code =
    t.content.length > 65000 || lang === 'plaintext'
      ? escape(t.content)
      : hljs
          .highlight(t.content, { language: lang, ignoreIllegals: true })
          .value.replace(
            /<span class="hljs-([^"]*)">/g,
            (_, cls) => '<span class="' + (names.get(cls) || names.get(cls.split(' ')[0]) || 'n') + '">',
          );
  return (
    '<div class="language-' +
    lang +
    ' highlighter-rouge"><div class="highlight"><pre class="highlight"><code>' +
    code +
    '</code></pre></div></div>\n'
  );
}
rules.fence = rules.code_block = codeblock;
rules.code_inline = (tokens, i) =>
  '<code class="language-plaintext highlighter-rouge">' + escape(tokens[i].content) + '</code>';
rules.s_open = () => '<del>';
rules.s_close = () => '</del>';
const fid = (m) => escape(m.label || String(m.id + 1)),
  rid = (m) => fid(m) + (m.subId ? ':' + m.subId : '');
rules.footnote_block_open = () => '<div class="footnotes" role="doc-endnotes">\n<ol>\n';
rules.footnote_block_close = () => '</ol>\n</div>\n';
rules.footnote_open = (ts, i) => '<li id="fn:' + fid(ts[i].meta) + '" role="doc-endnote">';
rules.footnote_ref = (ts, i) => {
  const m = ts[i].meta;
  return (
    '<sup id="fnref:' +
    rid(m) +
    '" role="doc-noteref"><a href="#fn:' +
    fid(m) +
    '" class="footnote" rel="footnote">' +
    (m.id + 1) +
    '</a></sup>'
  );
};
rules.footnote_anchor = (ts, i) => {
  const m = ts[i].meta;
  return (
    '\u00a0<a href="#fnref:' +
    rid(m) +
    '" class="reversefootnote" role="doc-backlink">&#8617;' +
    (m.subId ? '<sup>' + (m.subId + 1) + '</sup>' : '') +
    '</a>'
  );
};
// Keep Unicode paths in source form. HTML is always passed through the host's sanitizer.
md.normalizeLink = (s) => s;
md.normalizeLinkText = (s) => s;
const destination = md.helpers.parseLinkDestination;
md.helpers.parseLinkDestination = (s, p, end) => {
  const original = destination(s, p, end);
  if (!original.ok || s[p] === '<' || s[original.pos] !== ' ') return original;
  const extra = s
    .slice(original.pos, Math.min(end, original.pos + 2048))
    .match(/^ [^()\n"']*?(?=\)| +["'])/);
  if (extra && extra[0].trim()) {
    original.pos += extra[0].length;
    original.str += md.utils.unescapeAll(extra[0].trimEnd());
  }
  return original;
};
// Kramdown accepts closing emphasis next to CJK punctuation.
md.inline.State = class extends md.inline.State {
  scanDelims(start, split) {
    const r = super.scanDelims(start, split);
    const before = this.src[start - 1],
      after = this.src[start + r.length];
    if (before && after && split && /[\u3000-\u9fff\uff01-\uffef]/u.test(before + after)) {
      if (!/\s/u.test(after)) r.can_open = true;
      if (!/\s/u.test(before)) r.can_close = true;
    }
    return r;
  }
};
md.inline.ruler.before('escape', 'kd_math', (s, silent) => {
  if (!s.src.startsWith('$$', s.pos)) return false;
  const end = s.src.indexOf('$$', s.pos + 2);
  if (end < 0 || end + 2 > s.posMax) return false;
  if (!silent) s.push('kd_math', '', 0).content = s.src.slice(s.pos + 2, end).trim();
  s.pos = end + 2;
  return true;
});
rules.kd_math = (ts, i) =>
  ts[i].block ? '\\[' + escape(ts[i].content) + '\\]\n' : '\\(' + escape(ts[i].content) + '\\)';
md.block.ruler.before(
  'html_block',
  'media_block',
  (s, start, end, silent) => {
    const from = s.bMarks[start] + s.tShift[start];
    if (!/^<video(?:\s|>)/i.test(s.src.slice(from, from + 7))) return false;
    if (silent) return true;
    if (s.env.unclosedVideoFrom !== undefined && start >= s.env.unclosedVideoFrom) return false;
    let line = start;
    while (line < end && !/<\/video\s*>/i.test(s.src.slice(s.bMarks[line], s.eMarks[line]))) line++;
    if (line === end) {
      if (end >= s.lineMax) s.env.unclosedVideoFrom = start;
      return false;
    }
    const t = s.push('html_block', '', 0);
    t.map = [start, line + 1];
    t.content = s.getLines(start, line + 1, s.blkIndent, true);
    s.line = line + 1;
    return true;
  },
  { alt: ['paragraph', 'blockquote'] },
);
// Kramdown block attribute lists, restricted to IDs, class names and image dimensions.
function attrs(token, s) {
  if (!token) return;
  for (const a of s.matchAll(/([.#])([\p{L}\p{N}_:-]+)|(width|height)=["'](\d{1,4}%?)["']/gu)) {
    if (a[1] === '.') token.attrJoin('class', a[2]);
    else if (a[1] === '#') token.attrSet('id', a[2]);
    else if (token.type === 'image') token.attrSet(a[3], a[4]);
  }
}
md.block.ruler.before(
  'heading',
  'kd_attrs',
  (s, start, end, silent) => {
    const line = s.src.slice(s.bMarks[start] + s.tShift[start], s.eMarks[start]);
    if (!/^\{:[^{}]+\}\s*$/.test(line)) return false;
    if (silent) return true;
    let target;
    for (let i = s.tokens.length - 1; i >= 0; i--) {
      const t = s.tokens[i];
      if (t.level === s.level && t.map && t.map[1] === start) {
        target = t;
        break;
      }
      if (t.type === 'kd_attrs' || (t.map && t.map[1] < start)) break;
    }
    if (target) attrs(target, line);
    else {
      const t = s.push('kd_attrs', '', 0);
      t.content = line;
      t.hidden = true;
    }
    s.line = start + 1;
    return true;
  },
  { alt: ['paragraph', 'blockquote', 'list'] },
);
md.core.ruler.before('inline', 'kd_prep', ({ tokens, src, env }) => {
  if (env.footnotes?.refs) {
    for (const key of Object.keys(env.footnotes.refs)) {
      if (!/^:\w[\w-]*$/.test(key)) delete env.footnotes.refs[key];
    }
  }
  const stack = [];
  const lines = src.split('\n');
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i],
      next = tokens[i + 1];
    if (t.type === 'kd_attrs') attrs(next, t.content);
    if (t.type === 'paragraph_open' && next?.type === 'inline' && t.map) {
      const [from, until] = t.map;
      const boundary = (!from || !lines[from - 1]?.trim()) && !lines[until]?.trim();
      if (boundary && next.content.startsWith('\\$$') && next.content.endsWith('$$')) {
        next.content = next.content.slice(1);
      } else if (boundary) next.meta = { blockMath: true };
    }
    if (t.type === 'heading_open' && next?.type === 'inline') {
      const id = next.content.match(/[ \t]+\{#([\p{L}_:][\p{L}\p{N}_.:-]*)\}$/u);
      if (id) {
        t.attrSet('id', id[1]);
        next.content = next.content.slice(0, id.index);
      }
    }
    if (t.type === 'bullet_list_open' || t.type === 'ordered_list_open') {
      if (t.type === 'ordered_list_open') t.attrs = null;
      stack.push(t);
    }
    if (t.type === 'bullet_list_close' || t.type === 'ordered_list_close') stack.pop();
    if (
      t.type === 'list_item_open' &&
      tokens[i + 2]?.type === 'inline' &&
      next.type === 'paragraph_open' &&
      stack.length
    ) {
      const item = tokens[i + 2],
        box = item.content.match(/^\[([ xX])\]\s+/);
      const list = stack[stack.length - 1];
      if (box) {
        list.attrSet('class', 'task-list');
        item.content =
          '<input type="checkbox" class="task-list-item-checkbox" disabled="disabled"' +
          (box[1] === ' ' ? '' : ' checked="checked"') +
          ' />' +
          item.content.slice(box[0].length);
      }
      if (list.attrGet('class') === 'task-list') t.attrSet('class', 'task-list-item');
    }
    if (t.type === 'th_open' || t.type === 'td_open') {
      const style = t.attrGet('style');
      if (style) t.attrSet('style', style.replace('text-align:', 'text-align: '));
      if (!next.content) next.content = '\u00a0';
    }
  }
});
function typography(text) {
  return text
    .replace(
      /---|--|\.\.\.|<< | >>|<<|>>/g,
      (ch) =>
        ({
          '---': '—',
          '--': '–',
          '...': '…',
          '<< ': '«\u00a0',
          ' >>': '\u00a0»',
          '<<': '«',
          '>>': '»',
        })[ch],
    )
    .replace(/["']/g, (q, i, s) => {
      const close =
        (i > 0 && !/[\s\[({\\-]/.test(s[i - 1])) ||
        !s[i + 1] ||
        /\s/.test(s[i + 1]) ||
        /^\d\ds/.test(s.slice(i + 1, i + 4));
      return q === '"' ? (close ? '”' : '“') : close ? '’' : '‘';
    });
}
md.core.ruler.before('text_join', 'kd_text', ({ tokens }) => {
  const ids = new Map();
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== 'inline') continue;
    const parent = tokens[i - 1],
      parts = tokens[i].children;
    const strikes = [];
    for (let k = 0; k < parts.length; k++) {
      if (parts[k].type === 's_open') strikes.push(k);
      if (parts[k].type === 's_close' && strikes.length) {
        const start = strikes.pop();
        if (parts[start + 1]?.type === 's_open' && parts[k - 1]?.type === 's_close') {
          for (const p of [parts[start], parts[k]]) {
            p.type = 'text';
            p.content = '~~';
            p.nesting = 0;
          }
        }
      }
    }
    let auto = false,
      text = '';
    for (let k = 0; k < parts.length; k++) {
      const t = parts[k];
      if (t.type === 'link_open') auto = t.markup === 'autolink';
      if (t.type === 'link_close') auto = false;
      if (t.type === 'text' && !auto) {
        if (parts[k - 1]?.type === 'image') {
          const a = t.content.match(/^\{:[^{}\n]+\}/);
          if (a) {
            attrs(parts[k - 1], a[0]);
            t.content = t.content.slice(a[0].length);
          }
        }
        t.content = typography(t.content);
      }
      if (parent?.type === 'heading_open' && /^(?:text|text_special|code_inline|kd_math)$/.test(t.type))
        text += t.content;
    }
    if (tokens[i].meta?.blockMath && parts.length === 1 && parts[0].type === 'kd_math') {
      parent.hidden = true;
      tokens[i + 1].hidden = true;
      parts[0].block = true;
    }
    if (parent?.type === 'heading_open' && !parent.attrGet('id')) {
      const base = text
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- \t]/gu, '')
        .replace(/[ \t]/g, '-');
      const count = ids.get(base) || 0;
      ids.set(base, count + 1);
      const id = count ? base + '-' + count : base;
      if (id) parent.attrSet('id', id);
    }
  }
});
window.renderFallback = (markdown) => md.render(String(markdown));
