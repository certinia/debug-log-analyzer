/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Memento } from 'vscode';
import { workspace } from 'vscode';

import {
  COLUMN_OVERRIDE_SECTIONS,
  COLUMN_VIEW_SECTIONS,
  getColumnOverrides,
  getColumnViews,
  getConfig,
  getInspectorState,
  PRIVATE_SECTIONS,
  sameConfig,
  updateColumnOverride,
  type Config,
} from '../AppConfig.js';

function mockMemento(store: Record<string, unknown> = {}): Memento {
  return {
    keys: vi.fn(() => Object.keys(store)),
    get: vi.fn((key: string, fallback?: unknown) =>
      key in store ? store[key] : fallback,
    ) as Memento['get'],
    update: vi.fn(() => Promise.resolve()),
  } as unknown as Memento;
}

function mockLanaConfig(values: Record<string, unknown>): void {
  const config = {
    ...values,
    get: vi.fn(),
    has: vi.fn(() => false),
    inspect: vi.fn(() => undefined),
    update: vi.fn(),
  };
  vi.mocked(workspace.getConfiguration).mockReturnValue(
    config as unknown as ReturnType<typeof workspace.getConfiguration>,
  );
}

describe('getConfig', () => {
  afterEach(() => {
    vi.mocked(workspace.getConfiguration).mockReset();
  });

  it('seeds the database branch the merged settings tree never carries', () => {
    // `lana.database.*` is private globalState, so a fresh profile has no branch.
    mockLanaConfig({ timeline: {}, callTree: {}, inspector: {} });

    const config = getConfig();

    for (const view of ['soql', 'dml', 'sosl'] as const) {
      expect(config.database[view]).toEqual({ columnView: 'General', columnOverrides: {} });
    }
  });

  it('keeps values a legacy settings.json still carries', () => {
    mockLanaConfig({
      timeline: {},
      callTree: {},
      inspector: {},
      database: { soql: { columnView: 'Governor Limits' } },
    });

    const config = getConfig();

    expect(config.database.soql).toEqual({
      columnView: 'Governor Limits',
      columnOverrides: {},
    });
    expect(config.database.dml.columnView).toBe('General');
  });
});

describe('getConfig ui', () => {
  afterEach(() => {
    vi.mocked(workspace.getConfiguration).mockReset();
  });

  /** `registered` is false on a VS Code older than Modern UI, which has no such setting. */
  function mockWorkbench(registered: boolean, values: Record<string, boolean> = {}): void {
    const lana = { timeline: {}, callTree: {}, inspector: {}, inspect: vi.fn(() => undefined) };
    const workbench = {
      get: vi.fn((key: string, fallback?: unknown) => values[key] ?? fallback),
      inspect: vi.fn(() => (registered ? { key: 'modernUI', defaultValue: true } : undefined)),
    };
    vi.mocked(workspace.getConfiguration).mockImplementation(
      (section?: string) =>
        (section === 'workbench' ? workbench : lana) as unknown as ReturnType<
          typeof workspace.getConfiguration
        >,
    );
  }

  it('reads classic from a VS Code too old to have Modern UI, as that is all it shows', () => {
    mockWorkbench(false);

    expect(getConfig().ui).toEqual({ mode: 'classic' });
  });

  it.each([
    ['modern by default', {}, 'modern'],
    ['classic once the user turns Modern UI off', { 'experimental.modernUI': false }, 'classic'],
  ])('follows the Modern UI setting: %s', (_label, values, mode) => {
    mockWorkbench(true, values);

    expect(getConfig().ui.mode).toBe(mode);
  });
});

describe('sameConfig', () => {
  const base = (): Config =>
    ({
      timeline: { activeTheme: 'Dark', customThemes: { Custom: {} } },
      callTree: { columnView: 'General', columnOverrides: { Time: ['a', 'b'] } },
    }) as unknown as Config;

  it('holds when every value matches', () => {
    expect(sameConfig(base(), base())).toBe(true);
  });

  it.each([
    ['a changed value inside an open-ended record', 'Time', ['a', 'c']],
    ['an added key', 'Governor', ['x']],
  ])('sees %s', (_label, key, value) => {
    const changed = base();
    changed.callTree.columnOverrides[key] = value;

    expect(sameConfig(base(), changed)).toBe(false);
  });
});

describe('inspector size', () => {
  it('is private state, so a drag never writes to settings.json or syncs to another machine', () => {
    expect(PRIVATE_SECTIONS).toContain('inspector.sideSize');
  });

  it('reads the dragged size from globalState, and null before any drag', () => {
    const stored = mockMemento({ 'inspector.sideSize': 900, 'inspector.bottomSize': 300 });
    expect(getInspectorState(stored)).toMatchObject({ sideSize: 900, bottomSize: 300 });
    // A stored pixel default would keep a later default from reaching this user.
    expect(getInspectorState(mockMemento()).sideSize).toBeNull();
    expect(getInspectorState(mockMemento()).bottomSize).toBeNull();
  });
});

describe('AppConfig column overrides', () => {
  describe('getColumnOverrides', () => {
    it('reads each override section, defaulting to {}', () => {
      const globalState = mockMemento({
        'callTree.columnOverrides': { Time: ['a', 'b'] },
      });

      const overrides = getColumnOverrides(globalState);

      expect(overrides['callTree.columnOverrides']).toEqual({ Time: ['a', 'b'] });
      expect(overrides['database.soql.columnOverrides']).toEqual({});
      expect(overrides['database.dml.columnOverrides']).toEqual({});
      expect(Object.keys(overrides)).toEqual([...COLUMN_OVERRIDE_SECTIONS]);
    });
  });

  describe('getColumnViews', () => {
    it('reads every view preset from globalState, defaulting to General', () => {
      const globalState = mockMemento({ 'callTree.columnView': 'Memory' });

      const views = getColumnViews(globalState);

      // The Call Tree's view is remembered UI state, not a `lana.*` setting.
      expect(views['callTree.columnView']).toBe('Memory');
      expect(views['database.soql.columnView']).toBe('General');
      expect(Object.keys(views)).toEqual([...COLUMN_VIEW_SECTIONS]);
    });
  });

  describe('updateColumnOverride', () => {
    it('writes only to globalState', () => {
      const globalState = mockMemento();
      const value = { Time: ['a'] };

      updateColumnOverride(globalState, 'callTree.columnOverrides', value);

      expect(globalState.update).toHaveBeenCalledWith('callTree.columnOverrides', value);
      expect(workspace.getConfiguration).not.toHaveBeenCalled();
    });
  });
});
