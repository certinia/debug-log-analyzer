/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 *
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApexLog } from '@apexdevtools/apex-log-parser';

let apexLog: ApexLog | null = null;

import { logStoreFor } from '#core/log/LogStore.js';
import { setRange } from '#core/log/rangeScope.js';
import { WINDOW_UNREADABLE_TEXT } from '#core/log/windowStats.js';
import type { NamespaceTimeBar } from '../NamespaceTimeBar.js';
import { DEFAULT_MAX_SEGMENTS } from '../StackedTimeBar.js';
import '../NamespaceTimeBar.js';
import { logNamespacePalette } from '../namespacePalette.js';
import { namespaceEvent, log, type FakeEvent } from './fixtures/logEvents.js';
import { failWindowIndex } from '#test-helpers/apexLog.js';

const logOf = async (children: FakeEvent[]): Promise<void> => {
  apexLog = (await log(children)).log;
};

async function mount(props: Partial<Pick<NamespaceTimeBar, 'eventId' | 'eventIds'>> = {}) {
  const element = document.createElement('namespace-time-bar');
  // No provider in the test, so the consumed store is assigned straight on.
  Object.assign(element, { logStore: apexLog && logStoreFor(apexLog) }, props);
  document.body.append(element);
  // The first render only starts the index; the result lands a task later.
  for (let settle = 0; settle < 5; settle++) {
    await element.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 0));
    await element.updateComplete;
  }
  return element;
}

const bar = (element: NamespaceTimeBar) =>
  element.shadowRoot?.querySelector('stacked-time-bar') ?? null;

const segments = (element: NamespaceTimeBar) => bar(element)?.segments ?? [];

describe('namespace-time-bar', () => {
  beforeEach(() => {
    document.body.replaceChildren();
    apexLog = null;
    setRange(null);
  });

  it('scopes to the selected frame and everything below it', async () => {
    const frame = namespaceEvent('pkg', 40, [namespaceEvent('other', 10)]);
    await logOf([namespaceEvent('default', 100, [frame])]);

    const element = await mount({ eventId: frame.eventId });

    expect(segments(element).map(({ label }) => label)).toEqual(['pkg', 'other']);
    // The log's palette, not the scope's order: `other` keeps its log colour even
    // though it is second here and third in the log.
    expect(segments(element)[1]?.color).toBe(logNamespacePalette(apexLog!)('other'));
  });

  it('sums every occurrence of an aggregate, counting a nested one once', async () => {
    const inner = namespaceEvent('pkg', 20);
    const outer = namespaceEvent('pkg', 30, [inner]);
    await logOf([outer]);

    const element = await mount({ eventIds: [outer.eventId, inner.eventId] });

    expect(segments(element)[0]).toMatchObject({ label: 'pkg', value: 50 });
  });

  it('gathers the namespaces past the cap into one tail segment', async () => {
    const namespaces = Array.from(
      { length: DEFAULT_MAX_SEGMENTS },
      (_, index) => `ns${index}`,
    ).concat('nsA', 'nsB');
    // Descending self time, so the two smallest fall past the palette.
    await logOf(
      namespaces.map((namespace, index) =>
        namespaceEvent(namespace, (namespaces.length - index) * 10),
      ),
    );

    const shown = segments(await mount());

    expect(shown).toHaveLength(DEFAULT_MAX_SEGMENTS + 1);
    // nsA at 20 and nsB at 10.
    expect(shown.at(-1)).toMatchObject({ label: '2 others', value: 30 });
  });

  it('keeps its bar while a new scope in the same log adds up', async () => {
    const first = namespaceEvent('pkg', 40);
    const second = namespaceEvent('other', 10);
    await logOf([first, second]);
    const element = await mount({ eventId: first.eventId });
    const shown = bar(element);

    element.eventId = second.eventId;
    await element.updateComplete;
    expect(bar(element)).toBe(shown);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await element.updateComplete;

    expect(bar(element)).toBe(shown);
    expect(segments(element).map(({ label }) => label)).toEqual(['other']);
  });

  it("drops the last log's bar when the log changes", async () => {
    await logOf([namespaceEvent('pkg', 40)]);
    const element = await mount();
    const { store: nextStore } = await log([namespaceEvent('other', 10)]);
    // Held, so the new log's sum cannot land before the assertion.
    vi.spyOn(nextStore, 'logIndex').mockReturnValue(new Promise(() => {}));

    element.logStore = nextStore;
    await element.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(bar(element)).toBeNull();
    expect(element.shadowRoot?.querySelector('section-skeleton')).not.toBeNull();
  });

  it.each([
    ['a scope with no recorded time', () => logOf([namespaceEvent('pkg', 0)]), {}],
    ['a frame the log does not hold', () => logOf([namespaceEvent('pkg', 100)]), { eventId: 99 }],
    ['the lack of a log', async () => {}, {}],
  ])('notes %s', async (_name, setup, props) => {
    await setup();

    const element = await mount(props);

    expect(bar(element)).toBeNull();
    expect(element.shadowRoot?.querySelector('.note')?.textContent).toContain('No time');
  });
});

describe('namespace-time-bar with a timeline window', () => {
  beforeEach(() => {
    document.body.replaceChildren();
    apexLog = null;
    setRange(null);
  });

  afterEach(() => {
    setRange(null);
  });

  // A picked frame is answered as itself, wherever the timeline is looking: the
  // window here holds a nanosecond, so its own figures could not be these.
  it('answers for the picked frame, not the window', async () => {
    const frame = namespaceEvent('default', 100, [namespaceEvent('pkg', 500)]);
    await logOf([frame]);
    setRange({ start: 0, end: 1 });

    const element = await mount({ eventId: frame.eventId });

    expect(segments(element).map((segment) => segment.label)).toEqual(['pkg', 'default']);
    expect(segments(element).map((segment) => segment.value)).toEqual([500, 100]);
  });

  // The bar took its palette from the whole-log walk, which a window skips, so
  // mounting into a window left it with no colours and an empty note.
  it('answers for a window it mounts into', async () => {
    await logOf([namespaceEvent('default', 100, [namespaceEvent('pkg', 500)])]);
    // `default` owns 0 to 100, `pkg` 100 to 600.
    setRange({ start: 0, end: 350 });

    const element = await mount();
    const bars = segments(element);

    expect(bars.map((segment) => segment.label)).toEqual(['pkg', 'default']);
    expect(bars[0]?.value).toBeCloseTo(250, 3);
    expect(bars[1]?.value).toBeCloseTo(100, 3);
    expect(bars[0]?.color).toBe(logNamespacePalette(apexLog!)('pkg'));
  });

  // A failed read of the window left the section saying "Adding up" for good.
  it('says it cannot add up a window whose log it cannot read', async () => {
    await logOf([namespaceEvent('default', 100)]);
    const store = logStoreFor(apexLog!);
    failWindowIndex(store);
    setRange({ start: 0, end: 50 });

    const element = await mount();

    expect(element.shadowRoot?.querySelector('section-skeleton')).toBeNull();
    expect(element.shadowRoot?.querySelector('.note')?.textContent).toBe(WINDOW_UNREADABLE_TEXT);
  });
});
