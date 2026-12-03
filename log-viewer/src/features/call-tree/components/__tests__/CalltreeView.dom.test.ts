/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApexLog } from '@apexdevtools/apex-log-parser';

import { toAggregatedCallTree, toBottomUpTree, type BottomUpRow } from '../../utils/Aggregation.js';

// The columns read a parsed log, which the fake one is not.
vi.mock('../../grid/columns.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  timeOrderColumns: () => {
    built.push('time-order');
    return [];
  },
  aggregatedColumns: () => {
    built.push('aggregated');
    return [];
  },
  bottomUpColumns: () => {
    built.push('bottom-up');
    return [];
  },
}));
vi.mock('../../utils/Aggregation.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  buildAggregatedTree: (...args: unknown[]) => heldBuild(args[1], args[3]),
  buildBottomUpTree: (...args: unknown[]) => heldBuild(args[1], args[3]),
}));
// VsSelect extends vscode-single-select, whose setFormValue needs an
// ElementInternals jsdom lacks; the render would upgrade it.
vi.mock('../../../../components/VsSelect.js', () => ({}));
// Connecting the view reads settings twice: firstUpdated loads the column view,
// and category colouring subscribes. This suite has no extension host to answer.
vi.mock('../../../settings/Settings.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSettings: () => Promise.resolve({}),
  subscribeSettings: (apply: (settings: object) => void) => {
    applySettings = apply;
    return () => {};
  },
}));
vi.mock('../../../../components/grid/exportCsv.js', () => ({ exportCsv: vi.fn() }));

import { idOf, rawStoreOf, storeOf } from '#test-helpers/apexLog.js';
import { AlwaysVisible, NeverVisible, settle } from '#test-helpers/visibility.js';
import { columnWidthItems } from '../../../../components/grid/columnWidthMenu.js';
import { exportCsv } from '../../../../components/grid/exportCsv.js';
import { eventBus } from '#core/events/EventBus.js';
import type { LogIndex } from '#core/log/LogIndex.js';
import { LogStore, logStoreFor } from '#core/log/LogStore.js';
import { MergedTree } from '../../grid/mergedRows.js';
import { CalltreeView } from '../CalltreeView.js';

/** Which view each build made, in order. */
let built: string[] = [];
/** Finishes the newest merged build, where a test drives one that is in flight. */
let finishBuild: ((roots: object[]) => void) | null = null;
/** Whether a merged build waits to be finished by hand. */
let holdBuilds = false;
/** Pushes settings to the view, as the extension does on a change. */
let applySettings: (settings: object) => void = () => {};

/** The signals the merged builds were given, in order. */
let buildSignals: (AbortSignal | undefined)[] = [];

function heldBuild(options: unknown, rowsByKey: unknown): Promise<object[]> {
  buildSignals.push((options as { signal?: AbortSignal } | undefined)?.signal);
  if (!holdBuilds) {
    return Promise.resolve([]);
  }
  // The real build fills the rows by key as it makes them; this one is handed finished roots.
  const byKey = rowsByKey as Map<number, { first: BottomUpRow | null }> | undefined;
  return new Promise(
    (resolve) =>
      (finishBuild = (roots) => {
        const pending = [...(roots as BottomUpRow[])];
        for (let row = pending.pop(); row; row = pending.pop()) {
          if (byKey) {
            row._nextOfKey = byKey.get(row._keyId)?.first ?? null;
            byKey.set(row._keyId, { first: row });
          }
          pending.push(...(row._children ?? []));
        }
        resolve(roots);
      }),
  );
}

/** The hidden-row bar's Clear, by its accessible name. */
const CLEAR_BUTTON = '[aria-label="Clear filters and go to the hidden row"]';

/** The grids in the view's DOM. */
function grids(view: CalltreeView): Element[] {
  return [...view.renderRoot.querySelectorAll('lv-call-tree-grid')];
}

/** A log of no events. */
async function emptyLog(): Promise<ApexLog> {
  return (await rawStoreOf('')).log;
}

async function mountView(log?: ApexLog): Promise<CalltreeView> {
  const view = new CalltreeView();
  document.body.append(view);
  await view.updateComplete;
  view.logStore = logStoreFor(log ?? (await emptyLog()));
  await view.updateComplete;
  await settle();
  return view;
}

function widget<E extends Element = HTMLElement>(view: CalltreeView, selector: string): E {
  const found = view.renderRoot.querySelector<E>(selector);
  if (!found) {
    throw new Error(`no ${selector}`);
  }
  return found;
}

/** Sets a toolbar filter as a user does, through its control. */
const filterBy = {
  namespaces: (view: CalltreeView, selected: string[]) =>
    widget(view, 'datagrid-facet-filter[label="Namespace"]').dispatchEvent(
      new CustomEvent('datagrid-facet-change', { detail: { selected } }),
    ),
  range: (view: CalltreeView, label: 'Total Time' | 'Self Time', start: number | null) =>
    widget(view, `datagrid-range-filter[label="${label}"]`).dispatchEvent(
      new CustomEvent('datagrid-range-change', { detail: { range: { start, end: null } } }),
    ),
  type: (view: CalltreeView, value: string) => {
    const select = widget<HTMLElement & { value: string }>(view, 'vs-select[label="Type"]');
    select.value = value;
    select.dispatchEvent(new Event('change'));
  },
  toggle: (view: CalltreeView, title: 'Show Detail Events' | 'Show Debug Statements Only') =>
    widget<HTMLButtonElement>(view, `button[title="${title}"]`).click(),
};

/** The `aria-pressed` of the view's filter toggle labelled `label`. */
function togglePressed(view: CalltreeView, label: string): string | null | undefined {
  return [...view.renderRoot.querySelectorAll('button.pill-toggle')]
    .find((button) => button.textContent?.trim() === label)
    ?.getAttribute('aria-pressed');
}

describe('calltree-view table lifetime', () => {
  let view: CalltreeView;

  beforeEach(async () => {
    built = [];
    buildSignals = [];
    finishBuild = null;
    holdBuilds = false;
    globalThis.IntersectionObserver = AlwaysVisible as unknown as typeof IntersectionObserver;
    view = await mountView();
  });

  afterEach(() => {
    view.remove();
  });

  it('builds the grid for the log it is given', () => {
    expect(built).toEqual(['time-order']);
    expect(grids(view)).toEqual([view.timeOrderGrid]);
  });

  it('gives the grid it has the rows of a new log, and keeps its filters', async () => {
    filterBy.namespaces(view, ['ns']);
    const grid = view.timeOrderGrid;
    const filters = [...(grid?.filters ?? [])];
    const source = grid?.source;

    view.logStore = logStoreFor(await emptyLog());
    await view.updateComplete;
    await settle();

    expect(view.timeOrderGrid).toBe(grid);
    expect(grids(view)).toEqual([grid]);
    expect(grid?.source).not.toBe(source);
    expect(grid?.filters).toEqual(filters);
  });

  it('lists the namespaces of a new log in the render that shows it', async () => {
    const { store } = await storeOf(
      '09:18:22.6 (1000)|METHOD_ENTRY|[1]|01p|ns.Outer.run()\n' +
        '09:18:22.6 (2000)|METHOD_EXIT|[1]|ns.Outer.run()\n',
    );
    view.logStore = store;
    await view.updateComplete;

    const facet = widget<HTMLElement & { values: readonly string[] }>(
      view,
      'datagrid-facet-filter[label="Namespace"]',
    );
    // `storeOf` wraps the log in a `pkg` code unit.
    expect(facet.values).toEqual(['default', 'pkg']);
  });

  it('rebuilds the grid after a detach and a re-attach', async () => {
    const before = view.timeOrderGrid;
    view.remove();
    expect(view.timeOrderGrid).toBeNull();
    expect(before?.isConnected).toBe(false);

    document.body.append(view);
    await settle();

    expect(built).toEqual(['time-order', 'time-order']);
    expect(grids(view)).toEqual([view.timeOrderGrid]);
  });

  it('rebuilds under the filters the view was left with', async () => {
    filterBy.namespaces(view, ['ns']);
    const onShow = view.timeOrderGrid?.filters.length;
    expect(onShow).toBeGreaterThan(0);

    view.remove();
    document.body.append(view);
    await settle();

    // The chip still reads as on, so the rebuilt grid has to read the same way.
    expect(view.timeOrderGrid?.filters).toHaveLength(onShow!);
  });

  it('keeps a filter that did not change, so the grid keeps its work for it', () => {
    filterBy.namespaces(view, ['ns']);
    const before = [...(view.timeOrderGrid?.filters ?? [])];

    filterBy.namespaces(view, ['ns']);
    expect(view.timeOrderGrid?.filters).toEqual(before);

    filterBy.range(view, 'Total Time', 1);
    // Equal filters share their test function, so this holds only for the same objects.
    expect(view.timeOrderGrid?.filters).toEqual(expect.arrayContaining(before));
    expect(view.timeOrderGrid?.filters).toHaveLength(before.length + 1);
  });

  it('builds nothing where the view goes before it is seen', async () => {
    view.remove();
    built = [];
    // Back on screen, then gone again before the visibility answer is acted on.
    document.body.append(view);
    view.remove();
    await settle();

    expect(built).toEqual([]);
  });

  it.each([
    ['bottom-up', 'bottomUpGrid'],
    ['aggregated', 'aggregatedGrid'],
  ] as const)(
    'leaves a %s build the detach overtook to the one that replaced it',
    async (mode, field) => {
      holdBuilds = true;
      void view._setViewMode(mode);
      await settle();
      const overtaken = finishBuild!; // the held build set it
      const first = view[field];

      // Gone and back while the first build is still waiting on its tree.
      view.remove();
      holdBuilds = false;
      document.body.append(view);
      await settle();
      expect(built).toEqual(['time-order', mode, mode]);
      const newest = view[field];
      const rows = newest?.source?.roots;

      overtaken([{ id: 1, _pathId: 1 }]);
      await settle();

      // The view holds the newest grid now, so the overtaken build must not fill it.
      expect(view[field]).toBe(newest);
      expect(newest?.source?.roots).toBe(rows);
      expect(first?.source).toBeNull();
    },
  );

  it.each(['aggregated', 'bottom-up'] as const)(
    'tells the inspector of %s, switched back to mid-build, once its rows are in',
    async (mode) => {
      holdBuilds = true;
      void view._setViewMode(mode);
      await settle();
      const finish = finishBuild!; // the held build set it
      await view._setViewMode('time-order');

      const hasRows: boolean[] = [];
      const off = eventBus.on('detail:view', () =>
        hasRows.push(!!view[mode === 'aggregated' ? 'aggregatedGrid' : 'bottomUpGrid']?.source),
      );
      const back = view._setViewMode(mode);
      await settle();
      finish([{ id: 1, _pathId: 1, type: 'METHOD_ENTRY' }]);
      await back;
      off();

      expect(hasRows).toEqual([true]);
    },
  );

  it('stops a build when a detach destroys its grid', async () => {
    holdBuilds = true;
    void view._setViewMode('bottom-up');
    await settle();

    view.remove();
    holdBuilds = false;
    document.body.append(view);
    await settle();

    expect(buildSignals.map((signal) => signal?.aborted)).toEqual([true, false]);
  });

  // A copy of its own would hold every row a second time beside the Analysis view.
  it('shows the Bottom-Up rows every view of the log shares', async () => {
    await view._setViewMode('bottom-up');
    await settle();
    const shared = await MergedTree.bottomUp(view.logStore!); // mountView set it

    expect(view.bottomUpGrid?.source?.roots).toBe(shared?.source.roots);
  });

  it('offers Group only in bottom up', async () => {
    const picker = () => view.renderRoot.querySelector('#bottomup-groupby');
    expect(picker()).toBeNull();

    await view._setViewMode('bottom-up');
    await settle();

    expect(picker()?.getAttribute('slot')).toBe('group');
  });

  it('keeps the column view picked from its select', async () => {
    const picker = () =>
      view.renderRoot.querySelector('#column-view') as HTMLElement & { value: string };
    picker().value = 'Governor Limits';
    picker().dispatchEvent(new Event('change'));
    await view.updateComplete;

    expect(picker().querySelector('vscode-option[selected]')?.getAttribute('value')).toBe(
      'Governor Limits',
    );
  });

  it('rebuilds bottom up grouped the way it was left', async () => {
    await view._setViewMode('bottom-up');
    await settle();
    const picker = view.renderRoot.querySelector('#bottomup-groupby') as HTMLElement & {
      value: string;
    };
    picker.value = 'Namespace';
    picker.dispatchEvent(new Event('change'));
    await settle();
    const namespaceOf = (grid: CalltreeView['bottomUpGrid']) =>
      grid?.groupBy?.({ namespace: 'ns' } as BottomUpRow);
    expect(namespaceOf(view.bottomUpGrid)).toBe('ns');

    view.remove();
    document.body.append(view);
    await settle();

    expect(namespaceOf(view.bottomUpGrid)).toBe('ns');
  });

  it('rebuilds the view on show, not the one the log opened on', async () => {
    await view._setViewMode('bottom-up');
    await settle();
    expect(built).toEqual(['time-order', 'bottom-up']);

    view.remove();
    document.body.append(view);
    await settle();

    expect(built).toEqual(['time-order', 'bottom-up', 'bottom-up']);
  });

  it('names each grid by its view', async () => {
    await view._setViewMode('bottom-up');
    await settle();

    expect(view.timeOrderGrid?.label).toBe('Call tree, Time Order');
    expect(view.bottomUpGrid?.label).toBe('Call tree, Bottom-Up');
  });

  it('gives the expand button the grid on show', async () => {
    const button = view.shadowRoot?.querySelector('tree-expand-button');
    expect(button?.grid).toBe(view.timeOrderGrid);

    await view._setViewMode('bottom-up');
    await settle();

    expect(button?.grid).toBe(view.bottomUpGrid);
  });

  const toolbarClick = (label: string) =>
    view.renderRoot.querySelector<HTMLElement>(`toolbar-action[label="${label}"]`)?.click();

  it.each([
    ['time-order', 'timeOrderGrid'],
    ['aggregated', 'aggregatedGrid'],
    ['bottom-up', 'bottomUpGrid'],
  ] as const)(
    'exports and copies the %s grid, naming the file for the view',
    async (mode, field) => {
      await view._setViewMode(mode);
      await settle();
      const grid = view[field];
      if (!grid) {
        throw new Error(`no ${mode} grid`);
      }
      const copy = vi.spyOn(grid, 'copy').mockResolvedValue(undefined);
      toolbarClick('Export to CSV');
      toolbarClick('Copy to Clipboard');

      expect(exportCsv).toHaveBeenCalledWith(grid, `call-tree-${mode}.csv`);
      expect(copy).toHaveBeenCalled();
    },
  );

  it('opens the column menu from the toolbar', () => {
    const menu = view.renderRoot.querySelector('context-menu') as HTMLElement & {
      show: (...args: unknown[]) => void;
    };
    const show = vi.spyOn(menu, 'show').mockImplementation(() => {});
    toolbarClick('Columns');

    expect(show).toHaveBeenCalledTimes(1);
  });

  // One menu serves the three grids, so after a switch it must size the grid on show, not Time Order.
  it('sizes the columns of the grid on show after a view switch', async () => {
    await view._setViewMode('bottom-up');
    await settle();
    const sized = (grid: { autosizeColumns(): void } | null) =>
      grid && vi.spyOn(grid, 'autosizeColumns').mockImplementation(() => {});
    const timeOrder = sized(view.timeOrderGrid);
    const bottomUp = sized(view.bottomUpGrid);
    const autosizeAll = columnWidthItems(null).find(
      (item) => item.label === 'Autosize All Columns',
    );

    view.renderRoot
      .querySelector('context-menu')
      ?.dispatchEvent(new CustomEvent('menu-select', { detail: { itemId: autosizeAll?.id } }));

    expect(bottomUp).toHaveBeenCalled();
    expect(timeOrder).not.toHaveBeenCalled();
  });

  it('builds aggregated as a grid, under the filters in force', async () => {
    filterBy.namespaces(view, ['ns']);
    await view._setViewMode('aggregated');
    await settle();

    expect(built).toEqual(['time-order', 'aggregated']);
    expect(grids(view)).toContain(view.aggregatedGrid);
    // The namespace chip, and Show Details off.
    expect(view.aggregatedGrid?.filters).toHaveLength(2);
  });
});

describe('calltree-view category colorize', () => {
  let view: CalltreeView;
  const colorize = (on: boolean): void =>
    applySettings({ timeline: { customThemes: {} }, callTree: { categoryColorize: on } });

  beforeEach(async () => {
    globalThis.IntersectionObserver = AlwaysVisible as unknown as typeof IntersectionObserver;
    view = await mountView();
  });

  afterEach(() => {
    view.remove();
  });

  it('tints the open grids when the setting changes, and grids built after', async () => {
    colorize(true);
    expect(view.timeOrderGrid?.hasAttribute('category-colorize')).toBe(true);

    await view._setViewMode('bottom-up');
    await settle();
    expect(view.bottomUpGrid?.hasAttribute('category-colorize')).toBe(true);

    colorize(false);
    expect(view.timeOrderGrid?.hasAttribute('category-colorize')).toBe(false);
    expect(view.bottomUpGrid?.hasAttribute('category-colorize')).toBe(false);
  });

  // A time-order node holds only its row, so the strip read no category and showed none.
  it('colours a time-order row by its category', async () => {
    const { log, store } = await storeOf(
      '09:18:22.6 (1000)|METHOD_ENTRY|[1]|01p|ns.Outer.run()\n' +
        '09:18:22.6 (2000)|METHOD_EXIT|[1]|ns.Outer.run()\n',
    );
    view.remove();
    view = await mountView(log);
    const row = (await store.logIndex()).rowOf(idOf(log, 'ns.Outer.run()'));

    expect(view.timeOrderGrid?.rowClass?.({ row })).toBe('cat-apex');
  });
});

describe('calltree-view merged filters', () => {
  // Outer runs 5 ms; its query, debug line and exception take next to none.
  let store: LogStore;
  let index: LogIndex;
  const all = <R extends { _children?: R[] | null }>(of: readonly R[]): R[] =>
    of.flatMap((row) => [row, ...all(row._children ?? [])]);
  const rowsOf = {
    aggregated: () => all(toAggregatedCallTree(index, store)),
    'bottom-up': () => all(toBottomUpTree(index, store)),
  };
  const gridOf = (view: CalltreeView, mode: keyof typeof rowsOf) =>
    mode === 'aggregated' ? view.aggregatedGrid : view.bottomUpGrid;
  const filtersOf = (view: CalltreeView, mode: 'time-order' | keyof typeof rowsOf) =>
    ((mode === 'time-order' ? view.timeOrderGrid : gridOf(view, mode))?.filters ?? []) as {
      test: (row: object) => boolean;
    }[];
  /** The rows each filter passes on its own; ancestors kept for a match are the grid's job. */
  const kept = (view: CalltreeView, mode: keyof typeof rowsOf) => {
    const filters = filtersOf(view, mode);
    return rowsOf[mode]().filter((row) => filters.every((filter) => filter.test(row)));
  };
  const passing = (view: CalltreeView, mode: keyof typeof rowsOf): string[] =>
    kept(view, mode).map((row) => row.text);

  /** The types of the rows each filter of `mode` passes on its own. */
  const keptTypes = (
    view: CalltreeView,
    mode: 'time-order' | keyof typeof rowsOf,
  ): (string | undefined)[] => {
    if (mode !== 'time-order') {
      return kept(view, mode).map((row) => row.type);
    }
    const filters = filtersOf(view, mode);
    return Array.from({ length: index.rowCount }, (_, row) => ({ row }))
      .filter((node) => filters.every((filter) => filter.test(node)))
      .map(({ row }) => store.log.event(index.eventId[row]!)?.type);
  };
  const detailsPressed = async (view: CalltreeView): Promise<string | null | undefined> => {
    await view.updateComplete;
    return togglePressed(view, 'Details');
  };

  let view: CalltreeView;

  beforeEach(async () => {
    globalThis.IntersectionObserver = AlwaysVisible as unknown as typeof IntersectionObserver;
    ({ store } = await storeOf(
      '09:18:22.6 (1000)|METHOD_ENTRY|[1]|01p|ns.Outer.run()\n' +
        '09:18:22.6 (2000)|SOQL_EXECUTE_BEGIN|[2]|Aggregations:0|SELECT Id FROM Account\n' +
        '09:18:22.6 (2000)|SOQL_EXECUTE_END|[2]|Rows:1\n' +
        '09:18:22.6 (4000)|USER_DEBUG|[3]|DEBUG|hello\n' +
        '09:18:22.6 (4500)|VARIABLE_ASSIGNMENT|[3]|count|1\n' +
        '09:18:22.6 (5000)|EXCEPTION_THROWN|[4]|System.NullPointerException: boom\n' +
        '09:18:22.6 (5001000)|METHOD_EXIT|[1]|ns.Outer.run()\n',
    ));
    index = await store.logIndex();
    view = await mountView(store.log);
    filterBy.toggle(view, 'Show Detail Events');
  });

  afterEach(() => {
    view.remove();
  });

  // Each view takes its own Details filter: Bottom-Up shows frames only.
  it.each([
    ['time-order', true],
    ['aggregated', true],
    ['bottom-up', false],
  ] as const)(
    'hides the debug line from %s with Details off, and keeps the exception: %s',
    async (mode, keepsException) => {
      await view._setViewMode(mode);
      filterBy.toggle(view, 'Show Detail Events');
      const kept = keptTypes(view, mode);

      expect(kept).toContain('SOQL_EXECUTE_BEGIN');
      expect(kept).not.toContain('USER_DEBUG');
      expect(kept.includes('EXCEPTION_THROWN')).toBe(keepsException);
    },
  );

  it.each(['aggregated', 'bottom-up'] as const)(
    'filters %s rows on their own total time, self time and namespace',
    async (mode) => {
      await view._setViewMode(mode);
      filterBy.range(view, 'Total Time', 1);
      expect(passing(view, mode)).toContain('ns.Outer.run()');
      expect(passing(view, mode)).not.toContain('SELECT Id FROM Account');

      filterBy.range(view, 'Total Time', null);
      filterBy.range(view, 'Self Time', 1);
      expect(passing(view, mode)).toContain('ns.Outer.run()');
      expect(passing(view, mode)).not.toContain('SELECT Id FROM Account');

      filterBy.namespaces(view, ['other']);
      expect(passing(view, mode)).toEqual([]);
    },
  );

  it('filters aggregated rows on their type, and on debug only', async () => {
    await view._setViewMode('aggregated');
    filterBy.type(view, 'SOQL_EXECUTE_BEGIN');
    expect(passing(view, 'aggregated')).toEqual(['SELECT Id FROM Account']);

    filterBy.toggle(view, 'Show Debug Statements Only');
    expect(passing(view, 'aggregated')).toEqual(['DEBUG | hello']);

    filterBy.toggle(view, 'Show Debug Statements Only');
    filterBy.type(view, 'All');
    expect(passing(view, 'aggregated')).toEqual(
      expect.arrayContaining(['ns.Outer.run()', 'SELECT Id FROM Account']),
    );
  });

  it('clears the type filter when the selected type is picked again', async () => {
    await view._setViewMode('aggregated');
    const picker = view.renderRoot.querySelector('vs-select[label="Type"]');

    expect(picker?.getAttribute('deselectvalue')).toBe('All');
  });

  it('turns Details on for a detail type picked with Details off, and off again on All', async () => {
    await view._setViewMode('time-order');
    filterBy.toggle(view, 'Show Detail Events');

    filterBy.type(view, 'USER_DEBUG');
    expect(await detailsPressed(view)).toBe('true');
    expect(keptTypes(view, 'time-order')).toContain('USER_DEBUG');

    filterBy.type(view, 'All');
    expect(await detailsPressed(view)).toBe('false');
  });

  it('leaves Details off when All is picked with Details off', async () => {
    filterBy.toggle(view, 'Show Detail Events');
    filterBy.type(view, 'All');
    expect(await detailsPressed(view)).toBe('false');
  });

  it('keeps Details on from one detail type to another, and turns it off after', async () => {
    filterBy.toggle(view, 'Show Detail Events');
    filterBy.type(view, 'USER_DEBUG');
    filterBy.type(view, 'VARIABLE_ASSIGNMENT');
    expect(await detailsPressed(view)).toBe('true');

    filterBy.type(view, 'All');
    expect(await detailsPressed(view)).toBe('false');
  });

  it('leaves Details off for a frame type, which shows without it', async () => {
    filterBy.toggle(view, 'Show Detail Events');
    filterBy.type(view, 'SOQL_EXECUTE_BEGIN');
    expect(await detailsPressed(view)).toBe('false');
  });

  it('leaves Details on after a detail type when it was on before', async () => {
    filterBy.type(view, 'USER_DEBUG');
    filterBy.type(view, 'All');
    expect(await detailsPressed(view)).toBe('true');
  });

  it('keeps Details on when it is turned off and on by hand while a detail type is picked', async () => {
    filterBy.toggle(view, 'Show Detail Events');
    filterBy.type(view, 'USER_DEBUG');
    filterBy.toggle(view, 'Show Detail Events');
    filterBy.toggle(view, 'Show Detail Events');
    filterBy.type(view, 'All');
    expect(await detailsPressed(view)).toBe('true');
  });
});

describe('calltree-view inspector reveal', () => {
  // Outer calls Inner, so Outer heads its own bucket and is Inner's caller row too. The debug
  // line is a detail, which Bottom-Up hides while Details is off.
  let store: LogStore;
  let view: CalltreeView;

  beforeEach(async () => {
    globalThis.IntersectionObserver = AlwaysVisible as unknown as typeof IntersectionObserver;
    holdBuilds = true;
    ({ store } = await storeOf(
      '09:18:22.6 (1000)|METHOD_ENTRY|[1]|01p|ns.Outer.run()\n' +
        '09:18:22.6 (1500)|USER_DEBUG|[2]|DEBUG|hello\n' +
        '09:18:22.6 (2000)|METHOD_ENTRY|[2]|01p|ns.Inner.go()\n' +
        '09:18:22.6 (3000)|METHOD_EXIT|[2]|ns.Inner.go()\n' +
        '09:18:22.6 (5001000)|METHOD_EXIT|[1]|ns.Outer.run()\n',
    ));
    view = await mountView(store.log);
  });

  afterEach(() => {
    holdBuilds = false;
    view.remove();
  });

  const note = () => view.renderRoot.querySelector('.hidden-note');
  const bucketOf = (roots: BottomUpRow[], text: string) =>
    roots.find((row) => row.text === text)?.id;

  /** Shows Bottom-Up, built from the real log, and returns its rows. */
  async function toBottomUp(): Promise<BottomUpRow[]> {
    const switched = view._setViewMode('bottom-up');
    await settle();
    const roots = toBottomUpTree(await store.logIndex(), store);
    finishBuild?.(roots);
    await switched;
    return roots;
  }

  function hideEveryNamespace(): void {
    view.renderRoot.querySelector('datagrid-facet-filter[label="Namespace"]')?.dispatchEvent(
      new CustomEvent('datagrid-facet-change', {
        detail: { selected: ['other'] },
        bubbles: true,
      }),
    );
  }

  function reveal(text: string): void {
    eventBus.emit('inspector:reveal', { source: 'calltree', eventId: idOf(store.log, text) });
  }

  it('reveals the Bottom-Up bucket a frame heads, not a caller row it sits in', async () => {
    const roots = await toBottomUp();
    const grid = view.bottomUpGrid;
    if (!grid) {
      throw new Error('no bottom-up grid');
    }
    const goTo = vi.spyOn(grid, 'goTo').mockResolvedValue('selected');

    reveal('ns.Outer.run()');
    await settle();

    expect(goTo).toHaveBeenCalledWith([bucketOf(roots, 'ns.Outer.run()')], {
      scrollIfVisible: false,
    });
  });

  // The reveal looked for the new log's bucket in the old log's tree, and said filters hid it.
  it('reveals a Bottom-Up bucket of a new log once its tree is built, with no bar', async () => {
    await toBottomUp();
    const { store: next } = await storeOf(
      '09:18:22.6 (1000)|METHOD_ENTRY|[1]|01p|ns.Other.do()\n' +
        '09:18:22.6 (2000)|METHOD_EXIT|[1]|ns.Other.do()\n',
    );
    view.logStore = next;
    eventBus.emit('inspector:reveal', {
      source: 'calltree',
      eventId: idOf(next.log, 'ns.Other.do()'),
    });
    await settle();
    const roots = toBottomUpTree(await next.logIndex(), next);
    finishBuild?.(roots);
    await settle();
    await view.updateComplete;

    expect(view.bottomUpGrid?.selectedKey).toBe(bucketOf(roots, 'ns.Other.do()'));
    expect(note()).toBeNull();
  });

  // #1211: a finding in a filtered-out namespace selected nothing, with no word why. Clear
  // then went through the go-to path, which switches to Time Order.
  it('says so when a reveal names a row the filters hide, and Clear reaches it in the view on show', async () => {
    const roots = await toBottomUp();
    hideEveryNamespace();

    reveal('ns.Outer.run()');
    await settle();
    await view.updateComplete;
    expect(note()?.textContent).toContain('Row hidden by current filters');

    note()?.querySelector<HTMLElement>(CLEAR_BUTTON)?.click();
    await settle();
    await view.updateComplete;

    expect(view.viewMode).toBe('bottom-up');
    expect(view.bottomUpGrid?.selectedKey).toBe(bucketOf(roots, 'ns.Outer.run()'));
    expect(note()).toBeNull();
  });

  // Only Time Order knew Details could hide a row, so a grouped view left a detail hidden.
  it('turns Details on, with no bar, to reveal a Bottom-Up bucket only Details hides', async () => {
    const roots = await toBottomUp();

    reveal('DEBUG | hello');
    await settle();
    await view.updateComplete;

    const details = [...view.renderRoot.querySelectorAll('button.pill-toggle')].find(
      (button) => button.textContent?.trim() === 'Details',
    );
    expect(details?.getAttribute('aria-pressed')).toBe('true');
    expect(view.bottomUpGrid?.selectedKey).toBe(bucketOf(roots, 'DEBUG | hello'));
    expect(note()).toBeNull();
  });

  // The bar of a reveal named a row of the view left behind, and Clear reset filters for it.
  it('drops the bar when the view changes', async () => {
    await toBottomUp();
    hideEveryNamespace();
    reveal('ns.Outer.run()');
    await settle();
    await view.updateComplete;
    expect(note()).not.toBeNull();

    await view._setViewMode('time-order');
    await view.updateComplete;

    expect(note()).toBeNull();
  });

  // A reveal still running when the view changed put its bar over the new view.
  it('shows no bar from a reveal the view changed under', async () => {
    await toBottomUp();
    hideEveryNamespace();

    reveal('ns.Outer.run()');
    await view._setViewMode('time-order');
    await settle();
    await view.updateComplete;

    expect(note()).toBeNull();
  });
});

describe('calltree-view go to row', () => {
  let view: CalltreeView;

  afterEach(() => {
    view.remove();
  });

  it('puts keyboard focus on the grid, so its keys work at once', async () => {
    globalThis.IntersectionObserver = AlwaysVisible as unknown as typeof IntersectionObserver;
    const { log } = await storeOf(
      '09:18:22.6 (1000)|METHOD_ENTRY|[1]|01p|ns.Outer.run()\n' +
        '09:18:22.6 (1800)|METHOD_EXIT|[1]|ns.Outer.run()\n',
    );
    view = await mountView(log);

    await view._goToRow(idOf(log, 'ns.Outer.run()'));

    expect((view.renderRoot as ShadowRoot).activeElement === view.timeOrderGrid).toBe(true);
  });

  describe('to a row the filters hide', () => {
    // Debug Only keeps Outer as the parent of its debug line, and hides Inner. Details, off by
    // default, hides the debug line: it is a detail.
    const LOG =
      '09:18:22.6 (1000)|METHOD_ENTRY|[1]|01p|ns.Outer.run()\n' +
      '09:18:22.6 (1100)|USER_DEBUG|[2]|DEBUG|hello\n' +
      '09:18:22.6 (1200)|METHOD_ENTRY|[3]|01p|ns.Inner.go()\n' +
      '09:18:22.6 (1300)|METHOD_EXIT|[3]|ns.Inner.go()\n' +
      '09:18:22.6 (1800)|METHOD_EXIT|[1]|ns.Outer.run()\n';

    const note = () => view.renderRoot.querySelector('.hidden-note');
    const announced = () => view.renderRoot.querySelector('[role="status"]')?.textContent?.trim();
    const pressed = (label: string) => togglePressed(view, label);
    const pressClear = async () => {
      note()!.querySelector<HTMLElement>(CLEAR_BUTTON)!.click(); // each caller has just shown the note
      await settle();
      await view.updateComplete;
    };

    async function openWithDebugOnly(log: ApexLog): Promise<void> {
      view = await mountView(log);
      await view._goToRow(idOf(log, 'ns.Outer.run()'));
      filterBy.toggle(view, 'Show Debug Statements Only');
      await view.updateComplete;
    }

    beforeEach(() => {
      globalThis.IntersectionObserver = AlwaysVisible as unknown as typeof IntersectionObserver;
    });

    // Before, the tab switched and nothing was selected, with no word why.
    it('selects the nearest shown parent and says the filters hide the row', async () => {
      const { log } = await storeOf(LOG);
      await openWithDebugOnly(log);

      await view._goToRow(idOf(log, 'ns.Inner.go()'));
      await view.updateComplete;

      expect(view.timeOrderGrid?.selectedKey).toBe(idOf(log, 'ns.Outer.run()'));
      expect(note()?.textContent).toContain('Row hidden by current filters');
      expect(announced()).toContain('filters hide that row');
      expect(pressed('Debug Only')).toBe('true');
    });

    it('clears the filters and goes to the row when Clear is pressed', async () => {
      const { log } = await storeOf(LOG);
      await openWithDebugOnly(log);
      const inner = idOf(log, 'ns.Inner.go()');
      await view._goToRow(inner);
      await view.updateComplete;

      await pressClear();

      expect(pressed('Debug Only')).toBe('false');
      // Details does not hide Inner, so Clear leaves it as chosen.
      expect(pressed('Details')).toBe('false');
      expect(view.timeOrderGrid?.selectedKey).toBe(inner);
      expect(note()).toBeNull();
    });

    // An issue card can name a detail, such as a debug line. Details only sets how much shows,
    // so it is turned on, not reported; the bar is for the filters that set what shows.
    it('turns Details on, with no bar, when Details is what hides the row', async () => {
      const { log } = await storeOf(LOG);
      view = await mountView(log);
      const hello = idOf(log, 'DEBUG | hello');

      await view._goToRow(hello);
      await view.updateComplete;

      expect(pressed('Details')).toBe('true');
      expect(view.timeOrderGrid?.selectedKey).toBe(hello);
      expect(note()).toBeNull();
    });

    // Turning Details on cancelled the go-to doing it, so a namespace still hiding the row went unsaid.
    it('turns Details on and still says so when a namespace hides the row too', async () => {
      const { log } = await storeOf(LOG);
      view = await mountView(log);
      filterBy.namespaces(view, ['other']);

      await view._goToRow(idOf(log, 'DEBUG | hello'));
      await view.updateComplete;

      expect(pressed('Details')).toBe('true');
      expect(note()).not.toBeNull();
    });

    it('turns Details back off on Clear when only the Type pick turned it on', async () => {
      const { log } = await storeOf(LOG);
      view = await mountView(log);
      filterBy.type(view, 'USER_DEBUG');
      const inner = idOf(log, 'ns.Inner.go()');
      await view._goToRow(inner);
      await view.updateComplete;
      expect(pressed('Details')).toBe('true');

      await pressClear();

      expect(pressed('Details')).toBe('false');
      expect(view.timeOrderGrid?.selectedKey).toBe(inner);
    });

    // The grid selects nothing when even the top row is filtered out, which was silent.
    it('says so when the filters hide the row from the top, and Clear reaches it', async () => {
      const { log } = await storeOf(LOG);
      view = await mountView(log);
      filterBy.namespaces(view, ['other']);
      filterBy.range(view, 'Total Time', 0);
      const inner = idOf(log, 'ns.Inner.go()');
      await view._goToRow(inner);
      await view.updateComplete;
      expect(note()).not.toBeNull();
      // No parent is selected, so saying one is would mislead.
      expect(announced()).toContain('every row above it');

      await pressClear();

      expect(view.timeOrderGrid?.selectedKey).toBe(inner);
      // The controls show the reset, or they would still read as filtering.
      expect(
        widget<HTMLElement & { selected: string[] }>(view, 'datagrid-facet-filter').selected,
      ).toEqual([]);
      expect(
        widget<HTMLElement & { range: object }>(view, 'datagrid-range-filter[label="Total Time"]')
          .range,
      ).toEqual({ start: null, end: null });
    });

    it('drops the note when a filter changes', async () => {
      const { log } = await storeOf(LOG);
      await openWithDebugOnly(log);
      await view._goToRow(idOf(log, 'ns.Inner.go()'));
      await view.updateComplete;

      filterBy.toggle(view, 'Show Debug Statements Only');
      await view.updateComplete;

      expect(note()).toBeNull();
      expect(announced()).toBe('');
    });

    // Go to Call Tree from another tab: the tab's first build applied the filters again and cleared it.
    it('keeps the note when the tab builds its table after the go-to', async () => {
      const { log } = await storeOf(LOG);
      let show = () => {};
      globalThis.IntersectionObserver = class {
        private readonly callback: IntersectionObserverCallback;
        constructor(callback: IntersectionObserverCallback) {
          this.callback = callback;
        }
        observe(target: Element): void {
          show = () =>
            this.callback(
              [{ isIntersecting: true, target } as IntersectionObserverEntry],
              this as unknown as IntersectionObserver,
            );
        }
        disconnect(): void {}
      } as unknown as typeof IntersectionObserver;
      view = await mountView(log);
      filterBy.namespaces(view, ['other']);

      await view._goToRow(idOf(log, 'ns.Inner.go()'));
      show();
      await settle();
      await view.updateComplete;

      expect(note()).not.toBeNull();
    });

    it('drops the note when the log is replaced', async () => {
      const { log } = await storeOf(LOG);
      const next = (await storeOf(LOG)).store;
      await openWithDebugOnly(log);
      await view._goToRow(idOf(log, 'ns.Inner.go()'));
      await view.updateComplete;

      view.logStore = next;
      await settle();
      await view.updateComplete;

      expect(note()).toBeNull();
      expect(announced()).toBe('');
    });

    // The go-to ended on the old log and wrote its note over the new one.
    it('leaves no note from a go-to the log replaced while it ran', async () => {
      const { log } = await storeOf(LOG);
      const next = (await storeOf(LOG)).store;
      await openWithDebugOnly(log);

      const going = view._goToRow(idOf(log, 'ns.Inner.go()'));
      view.logStore = next;
      await going;
      await settle();
      await view.updateComplete;

      expect(note()).toBeNull();
    });

    // The go-to read the old filters, so its note named a row the new ones may show.
    it('leaves no note from a go-to a filter change overtook', async () => {
      const { log } = await storeOf(LOG);
      await openWithDebugOnly(log);

      const grid = view.timeOrderGrid!;
      const goTo = grid.goTo.bind(grid);
      grid.goTo = (path) => {
        const going = goTo(path);
        filterBy.toggle(view, 'Show Debug Statements Only');
        return going;
      };

      await view._goToRow(idOf(log, 'ns.Inner.go()'));
      await settle();
      await view.updateComplete;

      expect(note()).toBeNull();
    });

    it('says nothing when the row shows', async () => {
      const { log } = await storeOf(LOG);
      view = await mountView(log);

      await view._goToRow(idOf(log, 'ns.Inner.go()'));
      await view.updateComplete;

      expect(view.timeOrderGrid?.selectedKey).toBe(idOf(log, 'ns.Inner.go()'));
      expect(note()).toBeNull();
    });
  });

  // A go-to or reveal looked for the new log's row among the old log's rows, and said filters hid it.
  describe('while a new log loads', () => {
    const LOG =
      '09:18:22.6 (1000)|METHOD_ENTRY|[1]|01p|ns.Outer.run()\n' +
      '09:18:22.6 (1800)|METHOD_EXIT|[1]|ns.Outer.run()\n';
    const note = () => view.renderRoot.querySelector('.hidden-note');
    let release: () => void = () => {};

    /** Shows `next` in a view that had another log, with its Time Order rows held back. */
    async function loading(next: LogStore): Promise<void> {
      const index = await next.logIndex();
      const held = new Promise<LogIndex>((resolve) => (release = () => resolve(index)));
      vi.spyOn(next, 'logIndex').mockReturnValue(held);
      view.logStore = next;
      await view.updateComplete;
    }

    beforeEach(async () => {
      globalThis.IntersectionObserver = AlwaysVisible as unknown as typeof IntersectionObserver;
      view = await mountView();
    });

    it('goes to the row once the rows load, with no bar', async () => {
      const { store } = await storeOf(LOG);
      await loading(store);

      const going = view._goToRow(idOf(store.log, 'ns.Outer.run()'));
      await settle();
      release();
      await going;
      await view.updateComplete;

      expect(view.timeOrderGrid?.selectedKey).toBe(idOf(store.log, 'ns.Outer.run()'));
      expect(note()).toBeNull();
    });

    it('reveals the row once the rows load, with no bar', async () => {
      const { store } = await storeOf(LOG);
      await loading(store);

      eventBus.emit('inspector:reveal', {
        source: 'calltree',
        eventId: idOf(store.log, 'ns.Outer.run()'),
      });
      await settle();
      release();
      await settle();
      await view.updateComplete;

      expect(view.timeOrderGrid?.selectedKey).toBe(idOf(store.log, 'ns.Outer.run()'));
      expect(note()).toBeNull();
    });

    it('still reveals the row when a filter changes while the rows load', async () => {
      const { store } = await storeOf(LOG);
      await loading(store);

      eventBus.emit('inspector:reveal', {
        source: 'calltree',
        eventId: idOf(store.log, 'ns.Outer.run()'),
      });
      await settle();
      const selected = [...store.log.namespaces];
      filterBy.namespaces(view, selected);
      release();
      await settle();
      await view.updateComplete;

      expect(view.timeOrderGrid?.selectedKey).toBe(idOf(store.log, 'ns.Outer.run()'));
    });

    it('drops a reveal whose log is replaced again while the rows load', async () => {
      const { store } = await storeOf(LOG);
      await loading(store);

      eventBus.emit('inspector:reveal', {
        source: 'calltree',
        eventId: idOf(store.log, 'ns.Outer.run()'),
      });
      await settle();
      view.logStore = (await storeOf(LOG)).store;
      release();
      await settle();
      await view.updateComplete;

      expect(view.timeOrderGrid?.selectedKey).toBeNull();
      expect(note()).toBeNull();
    });
  });
});

describe('calltree-view type picker', () => {
  const OUTER =
    '09:18:22.6 (1000)|METHOD_ENTRY|[1]|01p|ns.Outer.run()\n' +
    '09:18:22.6 (1100)|SOQL_EXECUTE_BEGIN|[2]|Aggregations:0|SELECT Id FROM Account\n' +
    '09:18:22.6 (1200)|SOQL_EXECUTE_END|[2]|Rows:1\n' +
    '09:18:22.6 (1800)|METHOD_EXIT|[1]|ns.Outer.run()\n';
  const DML =
    '09:18:22.6 (1000)|DML_BEGIN|[1]|Op:Insert|Type:Account|Rows:1\n' +
    '09:18:22.6 (1100)|DML_END|[1]\n';

  let view: CalltreeView;

  beforeEach(() => {
    globalThis.IntersectionObserver = AlwaysVisible as unknown as typeof IntersectionObserver;
    view = new CalltreeView();
    document.body.append(view);
  });

  afterEach(() => {
    view.remove();
    vi.restoreAllMocks();
  });

  async function typeOptions(): Promise<(string | undefined)[]> {
    await view.updateComplete;
    await settle();
    await view.updateComplete;
    return [...view.renderRoot.querySelectorAll('vs-select[label="Type"] vscode-option')]
      .map((option) => option.textContent?.trim())
      .slice(1);
  }

  it("lists the log's types once each, sorted, and no exit lines", async () => {
    view.isVisible = true;
    view.logStore = (await storeOf(OUTER)).store;
    const types = await typeOptions();

    expect(types).toEqual([...new Set(types)].sort());
    expect(types).toEqual(expect.arrayContaining(['METHOD_ENTRY', 'SOQL_EXECUTE_BEGIN']));
    expect(types).not.toContain('');
    expect(types).not.toContain('METHOD_EXIT');
  });

  it('builds nothing for a log whose call tree is never shown', async () => {
    view.remove();
    globalThis.IntersectionObserver = NeverVisible as unknown as typeof IntersectionObserver;
    view = new CalltreeView();
    document.body.append(view);
    const logIndex = vi.spyOn(LogStore.prototype, 'logIndex');
    view.logStore = (await storeOf(OUTER)).store;
    await typeOptions();

    expect(logIndex).not.toHaveBeenCalled();
  });

  it('shows the types of the log it has now, not one it had before', async () => {
    const before = (await storeOf(OUTER)).log;
    const logIndex = LogStore.prototype.logIndex;
    let release = (): void => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    // The earlier log's index lands last, as a slow build would.
    vi.spyOn(LogStore.prototype, 'logIndex').mockImplementation(function (this: LogStore) {
      const built = logIndex.call(this);
      return this.log === before ? held.then(() => built) : built;
    });

    view.isVisible = true;
    view.logStore = logStoreFor(before);
    await view.updateComplete;
    view.logStore = (await storeOf(DML)).store;
    await typeOptions();
    release();
    const types = await typeOptions();

    expect(types).toContain('DML_BEGIN');
    expect(types).not.toContain('METHOD_ENTRY');
  });
});

describe('calltree-view find', () => {
  let view: CalltreeView;
  const results: number[] = [];
  const onResults = (e: Event): void => {
    results.push((e as CustomEvent<{ totalMatches: number }>).detail.totalMatches);
  };

  beforeEach(async () => {
    built = [];
    holdBuilds = false;
    globalThis.IntersectionObserver = AlwaysVisible as unknown as typeof IntersectionObserver;
    view = await mountView();
    results.length = 0;
    document.addEventListener('lv-find-results', onResults);
  });

  afterEach(() => {
    document.removeEventListener('lv-find-results', onResults);
    view.remove();
  });

  function startFind(text: string): void {
    const detail = { text, count: 1, options: { matchCase: false } };
    document.dispatchEvent(new CustomEvent('lv-find', { detail }));
  }

  async function find(text: string): Promise<void> {
    startFind(text);
    await settle();
  }

  function shownGrid(): NonNullable<CalltreeView['timeOrderGrid']> {
    const grid = view.timeOrderGrid;
    if (!grid) {
      throw new Error('no grid');
    }
    // jsdom does no layout, and find answers nothing for a view that is not on screen.
    Object.defineProperty(view, 'clientHeight', { configurable: true, value: 100 });
    vi.spyOn(grid, 'setCurrentMatch').mockResolvedValue();
    return grid;
  }

  it('shows no matches for a find a rebuild dropped, and searches again on the next Enter', async () => {
    const grid = shownGrid();
    const gridFind = vi
      .spyOn(grid, 'find')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ total: 2, current: -1 });

    await find('foo');
    expect(results).toEqual([0]);

    await find('foo');
    expect(gridFind).toHaveBeenCalledTimes(2);
    expect(results).toEqual([0, 2]);
  });

  it('ignores a find a newer one replaced', async () => {
    const grid = shownGrid();
    let finishFirst: (result: null) => void = () => {};
    vi.spyOn(grid, 'find')
      .mockImplementationOnce(() => new Promise((resolve) => (finishFirst = resolve)))
      .mockResolvedValueOnce({ total: 3, current: -1 });

    startFind('foo');
    await find('food');
    expect(results).toEqual([3]);

    finishFirst(null);
    await settle();
    expect(results).toEqual([3]);
  });

  it('searches again when the grid is reshaped under it', async () => {
    const grid = shownGrid();
    const gridFind = vi
      .spyOn(grid, 'find')
      .mockResolvedValueOnce({ total: 2, current: -1 })
      .mockResolvedValueOnce({ total: 1, current: -1 });

    await find('foo');
    grid.dispatchEvent(new CustomEvent('lv-grid-reshape', { detail: { reason: 'sort' } }));
    await settle();

    expect(gridFind).toHaveBeenLastCalledWith({ text: 'foo', matchCase: false });
    expect(results).toEqual([2, 1]);
  });

  it('clears the view it leaves, and searches the one it shows', async () => {
    const timeOrder = shownGrid();
    vi.spyOn(timeOrder, 'find').mockResolvedValue({ total: 2, current: -1 });
    const cleared = vi.spyOn(timeOrder, 'clearFind');
    await find('foo');
    // The new view's grid is made during the switch, so only its class can be stubbed.
    const gridFind = vi
      .spyOn(Object.getPrototypeOf(timeOrder) as typeof timeOrder, 'find')
      .mockResolvedValue({ total: 1, current: -1 });
    try {
      await view._setViewMode('bottom-up');
      await settle();

      expect(cleared).toHaveBeenCalled();
      expect(gridFind.mock.contexts).toContain(view.bottomUpGrid);
      expect(results[0]).toBe(2);
      expect(results.at(-1)).toBe(1);
    } finally {
      gridFind.mockRestore();
    }
  });

  it('keeps a search still running when the view switches, and searches the view it shows', async () => {
    const timeOrder = shownGrid();
    let finish: (result: null) => void = () => undefined;
    vi.spyOn(timeOrder, 'find').mockReturnValue(new Promise((resolve) => (finish = resolve)));
    // A clear ends a running grid search with null, as lv-grid does.
    vi.spyOn(timeOrder, 'clearFind').mockImplementation(() => finish(null));
    startFind('foo');
    const height = vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(100);
    const gridFind = vi
      .spyOn(Object.getPrototypeOf(timeOrder) as typeof timeOrder, 'find')
      .mockResolvedValue({ total: 1, current: -1 });
    try {
      await view._setViewMode('bottom-up');
      await settle();

      expect(results).not.toContain(0);
      expect(results.at(-1)).toBe(1);
    } finally {
      height.mockRestore();
      gridFind.mockRestore();
    }
  });
});
