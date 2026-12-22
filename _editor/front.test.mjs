import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSource, updateFront, fileName } from './front.js';

test('Plain Markdown remains plain until settings are applied', () => {
  const info = parseSource('# 标题\n\n正文\n');
  assert.equal(info.markdown, info.src);
  const post = parseSource(updateFront(info, 'yes', '2026-01-02', 'tech'));
  assert.equal(post.markdown, info.src);
  assert.equal(post.value.layout, 'default');
  assert.match(post.src, /title: "yes"/);
  assert.equal(fileName(post, ''), '2026-01-02-yes.md');
});

test('Updating an imported post retains its slug, timestamp, extra fields and body', () => {
  const file = '2026-01-01-original-slug.markdown';
  const info = parseSource(
    '---\ntitle: Title\ndate: 2026-01-02T03:00:00Z\ncategories: life\ncard_summary: Summary\n---\n\nBody.\n',
    file,
  );
  assert.equal(info.day, '2026-01-01');
  const updated = parseSource(updateFront(info, '新标题', info.day, 'tech'), file);
  assert.equal(updated.value.date, '2026-01-02T03:00:00Z');
  assert.equal(updated.value.card_summary, 'Summary');
  assert.deepEqual(updated.cats, ['tech']);
  assert.equal(updated.body, info.body);
  assert.equal(fileName(updated, file), '2026-01-01-original-slug.md');
});

test('Malformed YAML warns without losing the source', () => {
  const raw = '---\ntitle: [missing\n---\n\n正文';
  const info = parseSource(raw);
  assert.ok(info.warn);
  assert.equal(info.src, raw);
  assert.equal(info.markdown, '正文');
});

test('The download name cannot include a path and uses the selected date', () => {
  const info = parseSource('---\ntitle: "甲 / 乙"\ndate: 2026-01-03\n---\n');
  assert.equal(fileName(info, 'original.txt'), '2026-01-03-甲-乙.md');
  assert.equal(fileName(info, '2025-12-31-existing.md'), '2026-01-03-existing.md');
});
