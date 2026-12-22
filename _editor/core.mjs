import { RubyVM } from '@ruby/wasm-wasi';
import { Directory, File, OpenFile, PreopenDirectory, WASI } from '@bjorn3/browser_wasi_shim';

function files(contents) {
  const dir = new Directory(new Map());
  const encoder = new TextEncoder();
  for (const [path, text] of Object.entries(contents)) {
    const parts = path.split('/');
    const filename = parts.pop();
    let node = dir;
    for (const part of parts) {
      if (!node.contents.has(part)) node.contents.set(part, new Directory(new Map()));
      node = node.contents.get(part);
    }
    node.contents.set(filename, new File(encoder.encode(text), { readonly: true }));
  }
  return dir;
}

export async function initialize(module, contents, script) {
  const draft = new File([], { readonly: true });
  const wasi = new WASI(
    [],
    [],
    [
      new OpenFile(new File([])),
      new OpenFile(new File([])),
      new OpenFile(new File([])),
      new PreopenDirectory(
        '/',
        new Map([
          ['lib', files(contents)],
          ['draft.md', draft],
        ]),
      ),
    ],
    { debug: false },
  );
  const { vm } = await RubyVM.instantiateModule({
    module,
    wasip1: wasi,
    args: [
      'ruby.wasm',
      '--disable-gems',
      '--disable-did_you_mean',
      '--disable-error_highlight',
      '--disable-syntax_suggest',
      '-EUTF-8',
      '-e_=0',
    ],
  });
  // Only the bundled entry point is Ruby source. Markdown goes into
  // a read-only WASI file backed solely by this worker's memory.
  const convert = vm.eval(script);
  const encoder = new TextEncoder();
  return (markdown) => {
    draft.data = encoder.encode(markdown);
    try {
      return convert.call('call').toString();
    } finally {
      draft.data = new Uint8Array();
    }
  };
}
