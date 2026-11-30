/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 */
import { describe, expect, it } from 'vitest';
import { GridStore, sum, type Scheduler, type TreeSource } from '../index.js';
import { sortRows } from '../sort.js';
import { shown, slowScheduler, source } from './fixtures.js';

interface Node {
  key: string;
  value: number;
  children?: Node[];
}

const n = (key: string, value: number, ...children: Node[]): Node => ({
  key,
  value,
  children: children.length ? children : undefined,
});

/**
 *   a(3)          d(1)
 *   ├ b(2)        └ e(9)
 *   │ └ c(1)
 *   └ x(5)
 */
const tree = (): Node[] => [n('a', 3, n('b', 2, n('c', 1)), n('x', 5)), n('d', 1, n('e', 9))];

async function ready(store: GridStore<Node>): Promise<string[]> {
  await store.settled();
  return shown(store.snapshot().rows);
}

describe('GridStore', () => {
  it('shows only the roots of a tree at first', async () => {
    expect(await ready(new GridStore(source(tree())))).toEqual(['a-@0', 'd-@0']);
  });

  it('shows a flat list as it is', async () => {
    const flat: TreeSource<Node> = { roots: [n('p', 1), n('q', 2)], key: (r) => r.key };
    expect(await ready(new GridStore(flat))).toEqual(['p@0', 'q@0']);
  });

  it('shows no rows, a zero total and only a header row for no data', async () => {
    const store = new GridStore(source<Node>([]), { calcs: { value: sum((r) => r.value) } });
    expect(await ready(store)).toEqual([]);
    expect(store.snapshot().totals).toEqual({ value: 0 });
    expect(await store.exportText([{ title: 'Key', value: (r) => r.key }], { format: 'csv' })).toBe(
      '"Key"',
    );
  });

  it('starts a new source with every row closed, under the same sort and calcs', async () => {
    const store = new GridStore(source(tree()), { calcs: { value: sum((r) => r.value) } });
    await store.setSort({ value: (r) => r.value, dir: 'asc' });
    await store.expandAll();
    await store.setSource(source([...tree(), n('z', 7)]));
    expect(shown(store.snapshot().rows)).toEqual(['d-@0', 'a-@0', 'z@0']);
    expect(store.snapshot().totals).toEqual({ value: 11 });
  });

  it('starts expanded where the policy says so', async () => {
    const store = new GridStore(source(tree()), { expanded: (_row, depth) => depth === 0 });
    expect(await ready(store)).toEqual(['a+@0', 'b-@1', 'x@1', 'd+@0', 'e@1']);
  });

  it('expands and collapses every row', async () => {
    const store = new GridStore(source(tree()));
    await store.expandAll();
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b+@1', 'c@2', 'x@1', 'd+@0', 'e@1']);
    await store.collapseAll();
    expect(shown(store.snapshot().rows)).toEqual(['a-@0', 'd-@0']);
  });

  it('opens one level at a time, then does nothing once every row is open', async () => {
    const store = new GridStore(source(tree()));
    await store.expandLevel();
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b-@1', 'x@1', 'd+@0', 'e@1']);
    await store.expandLevel();
    const open = ['a+@0', 'b+@1', 'c@2', 'x@1', 'd+@0', 'e@1'];
    expect(shown(store.snapshot().rows)).toEqual(open);
    await store.expandLevel();
    expect(shown(store.snapshot().rows)).toEqual(open);
  });

  it('opens the shallowest closed level and leaves a row opened by hand open', async () => {
    const store = new GridStore(source(tree()));
    await store.settled();
    await store.toggle('a');
    await store.toggle('b');
    await store.expandLevel();
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b+@1', 'c@2', 'x@1', 'd+@0', 'e@1']);
  });

  it('keeps a row the policy opened when a step moves past it', async () => {
    const store = new GridStore(source(tree()), {
      expanded: (row) => row.key === 'a' || row.key === 'b',
    });
    await store.expandLevel();
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b+@1', 'c@2', 'x@1', 'd+@0', 'e@1']);
  });

  it('opens a row a filter hid only to the level the steps reached', async () => {
    const store = new GridStore(source(tree()));
    await store.setFilters([{ test: (r) => r.key !== 'c' }]);
    await store.expandLevel();
    await store.expandLevel();
    await store.setFilters([]);
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b-@1', 'x@1', 'd+@0', 'e@1']);
  });

  it('keeps a row the policy closed when a collapse step moves past it', async () => {
    const store = new GridStore(source(tree()), {
      expanded: (row) => row.key === 'a' || row.key === 'b',
    });
    await store.collapseLevel();
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b-@1', 'x@1', 'd-@0']);
  });

  it('reopens a row closed by hand without closing the level below it', async () => {
    const store = new GridStore(source(tree()));
    await store.expandLevel();
    await store.expandLevel();
    await store.toggle('a');
    await store.expandLevel();
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b+@1', 'c@2', 'x@1', 'd+@0', 'e@1']);
  });

  it('opens one level per call when the calls queue behind a build', async () => {
    const store = new GridStore(source(tree()));
    await Promise.all([store.expandLevel(), store.expandLevel()]);
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b+@1', 'c@2', 'x@1', 'd+@0', 'e@1']);
  });

  it('closes the deepest open level first', async () => {
    const store = new GridStore(source(tree()));
    await store.expandAll();
    await store.collapseLevel();
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b-@1', 'x@1', 'd+@0', 'e@1']);
    await store.collapseLevel();
    expect(shown(store.snapshot().rows)).toEqual(['a-@0', 'd-@0']);
  });

  it('splices one row open and closed, and keeps what was open beneath it', async () => {
    const store = new GridStore(source(tree()));
    await store.settled();
    await store.toggle('a');
    await store.toggle('b');
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b+@1', 'c@2', 'x@1', 'd-@0']);
    await store.toggle('a');
    expect(shown(store.snapshot().rows)).toEqual(['a-@0', 'd-@0']);
    await store.toggle('a', true);
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b+@1', 'c@2', 'x@1', 'd-@0']);
  });

  it('names the toggled row until the rows change again', async () => {
    const store = new GridStore(source(tree()));
    await store.settled();
    await store.toggle('a');
    expect(store.snapshot().toggled).toBe('a');
    await store.expandAll();
    expect(store.snapshot().toggled).toBeUndefined();
  });

  it('opens a subtree too large for one task in slices', async () => {
    const wide = n('root', 0, ...Array.from({ length: 5000 }, (_, i) => n(`c${i}`, i)));
    const store = new GridStore(source([wide]), { scheduler: slowScheduler() });
    await store.settled();
    const busy: boolean[] = [];
    store.subscribe((s) => busy.push(s.busy));
    await store.toggle('root');
    expect(busy).toContain(true);
    expect(store.snapshot().rows.size).toBe(5001);
    expect(store.snapshot().toggled).toBe('root');
  });

  it('leaves a row alone when it is not shown, has no children or is already in that state', async () => {
    const store = new GridStore(source(tree()));
    await store.settled();
    const before = store.snapshot().version;
    await store.toggle('c');
    await store.toggle('missing');
    await store.toggle('a', false);
    expect(store.snapshot().version).toBe(before);
  });

  it('sorts each sibling list and keeps expansion', async () => {
    const store = new GridStore(source(tree()));
    await store.expandAll();
    await store.setSort({ value: (r) => r.value, dir: 'desc' });
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'x@1', 'b+@1', 'c@2', 'd+@0', 'e@1']);
    await store.setSort(null);
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b+@1', 'c@2', 'x@1', 'd+@0', 'e@1']);
  });

  it('filters each level, hiding a failed row with its subtree', async () => {
    const store = new GridStore(source(tree()));
    await store.expandAll();
    await store.setFilters([{ test: (r) => r.key !== 'b' && r.key !== 'e' }]);
    // d keeps no child, so it is no longer a parent.
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'x@1', 'd@0']);
  });

  it('keeps the ancestors of a match when the filter asks for it', async () => {
    const store = new GridStore(source(tree()));
    await store.expandAll();
    await store.setFilters([{ test: (r) => r.key === 'c', keepAncestors: true }]);
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b+@1', 'c@2']);
  });

  it('shows a row only when every filter passes it', async () => {
    const store = new GridStore(source(tree()));
    await store.expandAll();
    await store.setFilters([
      { test: (r) => r.value < 9, keepAncestors: true },
      { test: (r) => r.key !== 'x' },
    ]);
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b+@1', 'c@2', 'd@0']);
  });

  it('says whether a toggle opened the row', async () => {
    const store = new GridStore(source(tree()));
    await store.settled();
    expect(await store.toggle('a')).toBe(true);
    expect(await store.toggle('a')).toBe(false);
    expect(await store.toggle('a', false)).toBe(false);
    expect(await store.toggle('x')).toBe(false);
  });

  it('runs a filter again on refresh, and keeps open rows open', async () => {
    const store = new GridStore(source(tree()));
    await store.expandAll();
    let hidden = 'c';
    await store.setFilters([{ test: (r) => r.key !== hidden, keepAncestors: true }]);
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b@1', 'x@1', 'd+@0', 'e@1']);

    hidden = 'e';
    await store.refresh();
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b+@1', 'c@2', 'x@1', 'd@0']);
  });

  it('sums the calcs again on refresh', async () => {
    let scale = 1;
    const store = new GridStore(source(tree()), {
      calcs: { total: sum((r: Node) => r.value * scale) },
    });
    await store.settled();
    expect(store.snapshot().totals.total).toBe(4);

    scale = 10;
    const rows = store.snapshot().rows;
    await store.refresh();
    expect(store.snapshot().totals.total).toBe(40);
    // No filter is on, so the rows on screen stay as they are.
    expect(store.snapshot().rows).toBe(rows);
  });

  it('reveals a deep row by expanding its ancestors', async () => {
    const store = new GridStore(source(tree()));
    expect(await store.reveal(['a', 'b', 'c'])).toBe(2);
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b+@1', 'c@2', 'x@1', 'd-@0']);
  });

  it('reveals the deepest shown row when a filter hides the rest of the path', async () => {
    const store = new GridStore(source(tree()));
    await store.setFilters([{ test: (r) => r.key !== 'c' }]);
    expect(await store.reveal(['a', 'b', 'c'])).toBe(1);
    expect(await store.reveal(['zz'])).toBe(-1);
  });

  it('reveals a row on an open path without building the rows again', async () => {
    const store = new GridStore(source(tree()));
    await store.reveal(['a', 'b', 'c']);
    const rows = store.snapshot().rows;
    expect(await store.reveal(['a', 'x'])).toBe(3);
    expect(store.snapshot().rows).toBe(rows);
  });

  it('gives the error a step throws to its callers and the snapshot, then stays usable', async () => {
    const store = new GridStore(source(tree()));
    await store.settled();
    const boom = new Error('boom');
    const failing = store.setFilters([
      {
        test: () => {
          throw boom;
        },
      },
    ]);
    const waiting = store.settled();
    await expect(failing).rejects.toBe(boom);
    await expect(waiting).rejects.toBe(boom);
    expect(store.snapshot().busy).toBe(false);
    expect(store.snapshot().failed?.error).toBe(boom);
    expect(shown(store.snapshot().rows)).toEqual(['a-@0', 'd-@0']);
    await store.setFilters([]);
    expect(store.snapshot().failed).toBeUndefined();
    await store.expandAll();
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b+@1', 'c@2', 'x@1', 'd+@0', 'e@1']);
  });

  it('keeps the error when a row opens on the rows from before it', async () => {
    const store = new GridStore(source(tree()));
    await store.settled();
    const boom = new Error('boom');
    const failing = store.setFilters([
      {
        test: (row) => {
          if (row.key === 'x') {
            throw boom;
          }
          return true;
        },
      },
    ]);
    await expect(failing).rejects.toBe(boom);
    expect(await store.toggle('d')).toBe(true);
    expect(shown(store.snapshot().rows)).toEqual(['a-@0', 'd+@0', 'e@1']);
    expect(store.snapshot().failed?.error).toBe(boom);
  });

  it('builds a change that came while a step threw, and gives no one the replaced error', async () => {
    const store = new GridStore(source(tree()));
    await store.settled();
    let newer: Promise<void> | null = null;
    const failing = store.setFilters([
      {
        test: () => {
          newer ??= store.setFilters([]);
          throw new Error('boom');
        },
      },
    ]);
    await expect(failing).resolves.toBeUndefined();
    await expect(newer).resolves.toBeUndefined();
    expect(store.snapshot().failed).toBeUndefined();
    await store.expandAll();
    expect(shown(store.snapshot().rows)).toEqual(['a+@0', 'b+@1', 'c@2', 'x@1', 'd+@0', 'e@1']);
  });

  it('gives the same rows when every step is sliced', async () => {
    const store = new GridStore(source(tree()), { scheduler: slowScheduler() });
    await store.expandAll();
    await store.setSort({ value: (r) => r.value, dir: 'asc' });
    expect(shown(store.snapshot().rows)).toEqual(['d+@0', 'e@1', 'a+@0', 'b+@1', 'c@2', 'x@1']);
  });

  it('lets the newest change win while a step runs, and resolves every caller', async () => {
    const roots = Array.from({ length: 2000 }, (_, i) => n(`r${i}`, i, n(`c${i}`, i)));
    const store = new GridStore(source(roots), { scheduler: slowScheduler() });
    await store.settled();
    const expanding = store.expandAll();
    const collapsing = store.collapseAll();
    await Promise.all([expanding, collapsing]);
    expect(store.snapshot().rows.size).toBe(2000);
    expect(store.snapshot().busy).toBe(false);
  });

  it('drops a find or export when the rows change between its slices', async () => {
    let frozen = false;
    let t = 0;
    const scheduler: Scheduler = {
      now: () => (frozen ? t : (t += 100)),
      yield: () => new Promise((r) => setTimeout(r, 0)),
    };
    const roots = Array.from({ length: 2000 }, (_, i) => n(`r${i}`, i));
    const store = new GridStore(source(roots), { scheduler });
    await store.settled();
    const exporting = store.exportText([{ title: 'Key', value: (r) => r.key }], { format: 'csv' });
    const finding = store.find({ text: 'r' }, [(r) => r.key]);
    await new Promise((r) => setTimeout(r, 0));
    frozen = true;
    await store.setSort({ value: (r) => r.value, dir: 'desc' });
    frozen = false;
    expect(await exporting).toBeNull();
    expect(await finding).toBeNull();
  });

  it('tells subscribers about each new snapshot', async () => {
    const store = new GridStore(source(tree()));
    await store.settled();
    const versions: number[] = [];
    const stop = store.subscribe((s) => versions.push(s.version));
    await store.expandAll();
    stop();
    await store.collapseAll();
    expect(versions.length).toBeGreaterThan(0);
    expect(versions).toEqual([...versions].sort((a, b) => a - b));
    expect(store.snapshot().version).toBeGreaterThan(versions.at(-1) ?? 0);
  });
});

describe('sortRows', () => {
  const rows = (...values: (number | null)[]): { v: number | null }[] => values.map((v) => ({ v }));
  const order = (dir: 'asc' | 'desc'): (number | null)[] =>
    sortRows(rows(2, null, 3, 1, null), { value: (r) => r.v, dir }).map((r) => r.v);

  it('puts empty values last in both directions', () => {
    expect(order('asc')).toEqual([1, 2, 3, null, null]);
    expect(order('desc')).toEqual([3, 2, 1, null, null]);
  });

  it('compares text naturally, numbers in text included', () => {
    const names = ['item10', 'Item2', 'item1'].map((v) => ({ v }));
    const sorted = sortRows(names, { value: (r) => r.v, dir: 'asc' });
    expect(sorted.map((r) => r.v)).toEqual(['item1', 'Item2', 'item10']);
  });

  it('reverses a custom compare for descending', () => {
    expect(sortRows([1, 3, 2], { compare: (a, b) => a - b, dir: 'desc' })).toEqual([3, 2, 1]);
  });
});
