import fs from 'node:fs';
import zlib from 'node:zlib';
import { RubyVM } from '@ruby/wasm-wasi';
import { File, OpenFile, PreopenDirectory, WASI } from '@bjorn3/browser_wasi_shim';
const source = fs.readFileSync('node_modules/@ruby/3.3-wasm-wasi/dist/ruby+stdlib.wasm');
const wasi = new WASI(
  [],
  [],
  [
    new OpenFile(new File([])),
    new OpenFile(new File([])),
    new OpenFile(new File([])),
    new PreopenDirectory('/', new Map()),
  ],
  { debug: false },
);
const { vm } = await RubyVM.instantiateModule({
  module: await WebAssembly.compile(source),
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
const contents = {};
for (const gem of ['kramdown-2.4.0', 'kramdown-parser-gfm-1.1.0', 'rouge-3.30.0', 'rexml-3.4.1']) {
  const root = process.env.GEMS_DIR + '/' + gem + '/lib/';
  for (const path of fs.readdirSync(root, { recursive: true })) {
    if (
      !path.endsWith('.rb') ||
      path.startsWith('rouge/demos/') ||
      path.startsWith('rouge/plugins/') ||
      path === 'rouge/cli.rb'
    )
      continue;
    if (contents[path]) throw new Error('Path overlap ' + path);
    contents[path] = fs.readFileSync(root + path, 'utf8');
  }
}
const stdlib = '/usr/local/lib/ruby/3.3.0/';
vm.eval(
  'require "yaml"; require "erb"; require "set"; require "pathname"; require "cgi"; require "forwardable"; require "uri"; require "stringio"; require "delegate"; require "date"; require "psych"; require "base64"; require "ripper"',
);
for (const file of vm.eval('$LOADED_FEATURES.join("\\n")').toString().split('\n')) {
  if (!file.startsWith(stdlib) || file.startsWith(stdlib + 'wasm32-wasi/')) continue;
  contents[file.substring(stdlib.length)] = vm
    .eval('File.read(' + JSON.stringify(file) + ')')
    .toString();
}
console.log(Object.keys(contents).length, contents['yaml.rb']?.length);
const gems = Buffer.from(JSON.stringify(contents));

const gzip = (file, src) => {
  const dst = zlib.gzipSync(src, { level: 9 });
  fs.writeFileSync('../editor/engine/' + file, dst);
  console.log(file, src.length, dst.length);
};
gzip('gems.bin', gems);
gzip('ruby.bin', fs.readFileSync('node_modules/@ruby/3.3-wasm-wasi/dist/ruby.wasm'));
