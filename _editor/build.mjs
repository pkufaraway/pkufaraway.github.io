import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';
import { collectNotices } from './notices.cjs';

// The committed JS works directly on GitHub Pages. Node is only used to rebuild it.
const inputs = {};
for (const [entry, output] of [
  ['app.js', 'app.js'],
  ['fallback.mjs', 'fallback.js'],
  ['worker.mjs', 'engine/worker.js'],
]) {
  const worker = output.startsWith('engine/');
  const { metafile } = await build({
    entryPoints: [entry],
    outfile: '../editor/' + output,
    bundle: true,
    minify: true,
    format: 'iife',
    target: worker ? 'es2022' : 'es2020',
    charset: 'utf8',
    loader: { '.rb': 'text' },
    legalComments: 'inline',
    metafile: true,
    banner: {
      js: worker
        ? '/* Ruby WASM and Kramdown. See NOTICES.txt. */'
        : '/* Built from _editor/. See LICENSES.txt. */',
    },
  });
  if (!worker) Object.assign(inputs, metafile.inputs);
}
writeFileSync('../editor/LICENSES.txt', collectNotices({ inputs }));
