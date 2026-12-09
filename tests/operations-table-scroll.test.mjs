import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('operations tables pass vertical scroll to their page or drawer, and the drawer keeps its own boundary', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  function overscroll(selector) {
    const start = html.indexOf(selector + '{');
    assert.notEqual(start, -1, selector);
    const rule = html.slice(start + selector.length + 1, html.indexOf('}', start));
    const axes = { x: 'auto', y: 'auto' };
    for (const [, axis, value] of rule.matchAll(/(?:^|;)\s*overscroll-behavior(?:-([xy]))?\s*:\s*([^;]+)/g)) {
      const [x, y = x] = value.trim().split(/\s+/);
      if (axis !== 'y') axes.x = x;
      if (axis !== 'x') axes.y = y;
    }
    return axes;
  }
  assert.deepEqual(overscroll('.ops-table-wrap'), { x: 'contain', y: 'auto' });
  assert.equal(overscroll('.compact-drawer-body').y, 'contain');
});
