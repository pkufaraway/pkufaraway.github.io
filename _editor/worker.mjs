import { initialize } from './core.mjs';
import entry from './renderer.rb';

// Both resources are bundled with the site. Loading uses no content from
// the draft. Gzip packing keeps the initial worker download below 6 MB.
async function unpack(name) {
  const url = new URL(name, self.location.href);
  const result = await fetch(url, { mode: 'same-origin' });
  if (!result.ok) throw new Error(name + ' (' + result.status + ')');
  const bytes = new Uint8Array(await result.arrayBuffer());
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new Response(bytes);
  const gzip = new DecompressionStream('gzip');
  return new Response(new Blob([bytes]).stream().pipeThrough(gzip));
}

async function start() {
  const [module, libraries] = await Promise.all([
    unpack('ruby.bin')
      .then((r) => r.arrayBuffer())
      .then((bytes) => WebAssembly.compile(bytes)),
    unpack('gems.bin').then((r) => r.json()),
  ]);
  const render = await initialize(module, libraries, entry);
  // Smoke-test the full path before the UI reports a working renderer.
  if (!render('## 中文\n').includes('<h2 id="中文">中文</h2>')) {
    throw new Error('Kramdown 初始化校验失败');
  }
  self.onmessage = ({ data }) => {
    const { id, markdown } = data;
    try {
      if (typeof markdown !== 'string') throw new TypeError('正文须为字符串');
      self.postMessage({ id, html: render(markdown) });
    } catch {
      // Do not log an exception that might contain part of a private draft.
      self.postMessage({ id, error: 'Kramdown 暂时无法解析这篇草稿。' });
    }
  };
  self.postMessage({ type: 'ready' });
}
start().catch((error) => self.postMessage({ type: 'error', error: String(error) }));
