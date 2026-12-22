'use strict';
const { readFileSync, readdirSync } = require('node:fs');
const { resolve, join, relative, sep } = require('node:path');
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n?/g, '\n');

function collectNotices(meta) {
  const roots = new Set();
  for (const input of Object.keys(meta.inputs)) {
    // Take the innermost dependency, including both segments of scoped names.
    const parts = relative(__dirname, resolve(__dirname, input.replaceAll('\\', '/'))).split(sep);
    if (parts[0] !== 'node_modules') continue;
    const i = parts.lastIndexOf('node_modules') + 1;
    roots.add(join(__dirname, ...parts.slice(0, i + (parts[i].startsWith('@') ? 2 : 1))));
  }
  if (!roots.size) throw new Error('No npm inputs found in the esbuild metafile.');
  const sections = new Map();
  for (const dir of [...roots].sort()) {
    const pkg = JSON.parse(read(join(dir, 'package.json')));
    const key = pkg.name + '@' + pkg.version;
    const notices = readdirSync(dir, { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isFile() && /^(?:licen[cs]e|notice|copying|copyright)(?:[._-].*)?$/i.test(entry.name),
      )
      .map((entry) => entry.name)
      .sort()
      .map((file) => file + '\n\n' + read(join(dir, file)).trimEnd());
    if (!notices.length) throw new Error('No license text found for ' + key);
    sections.set(key, [key + '  ' + (pkg.license || ''), ...notices].join('\n\n'));
  }
  return (
    ['Third-party software licenses and notices', ...sections.values()].join(
      '\n\n' + '='.repeat(72) + '\n\n',
    ) + '\n'
  );
}

module.exports = { collectNotices };
