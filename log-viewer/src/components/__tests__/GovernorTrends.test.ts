/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 *
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LitElement } from 'lit';

import type { ApexLog } from '@apexdevtools/apex-log-parser';

import { stubStore } from '#test-helpers/apexLog.js';
import { eventBus } from '#core/events/EventBus.js';
import { describeLevelGap, findLevelGap } from '#core/log/levelCapabilities.js';
import type { LogStore } from '#core/log/LogStore.js';
import type { NoDataSpan } from '../../features/timeline/types/flamechart.types.js';
import { NO_GOVERNOR_USAGE_TEXT } from '../governorCopy.js';
import type { TrendSeries } from '../governorTrendData.js';

// The charts are driven from one stub series, so the seek is the only logic
// under test. `pointAt` stays real: the click reads the series through it.
let series: TrendSeries[];
vi.mock('../governorTrendData.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../governorTrendData.js')>()),
  governorTrendSeries: () => series,
}));
vi.mock('../../features/timeline/optimised/apex-limit-series.js', () => ({
  apexLimitSeries: () => ({ events: [] }),
}));

import '../GovernorTrends.js';

const LOG_NS = 1_000;

const trend = (label = 'SOQL queries', gaps: NoDataSpan[] = []): TrendSeries => ({
  label,
  points: [
    { t: 0, ratio: 0, used: 0 },
    { t: 400, ratio: 40, used: 40 },
    { t: 800, ratio: 90, used: 90 },
  ],
  used: 90,
  limit: 100,
  finalRatio: 90,
  format: String,
  gaps,
});

// The Timeline draws 0 to the log's end, so the charts measure by that. `duration.total` starts at
// the first event instead, and is set apart here so a chart cannot pass on the wrong one.
const aLog = () =>
  stubStore({
    columns: { endTimestamp: [LOG_NS] },
    duration: { total: LOG_NS - 200 },
  } as unknown as ApexLog);

async function mount(store: LogStore = aLog()): Promise<LitElement> {
  const element = document.createElement('governor-trends');
  // No provider in the test, so the consumed store is assigned straight on.
  (element as unknown as { logStore: LogStore }).logStore = store;
  document.body.append(element);
  await element.updateComplete;
  // The derived value lands a microtask after the render that asks for it.
  await element.updateComplete;
  return element;
}

/** The chart, given a width so a pointer x maps to a time. */
function chartOf(element: LitElement, at = 0): HTMLButtonElement {
  const chart = element.shadowRoot!.querySelectorAll('.trend__chart')[at] as HTMLButtonElement;
  chart.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 44 }) as DOMRect;
  return chart;
}

/** A key press on a chart. */
const press = (chart: HTMLButtonElement, key: string, init: KeyboardEventInit = {}) =>
  chart.dispatchEvent(new KeyboardEvent('keydown', { key, ...init }));

/** A pointer over a chart, at an x the chart's width maps to a time. */
const hover = (chart: HTMLButtonElement, clientX: number) =>
  chart.dispatchEvent(new MouseEvent('pointermove', { clientX }));

/** A click. `detail` is 1 for a real pointer and 0 where there are no
 *  coordinates: assistive tech, or `click()`. */
const click = (chart: HTMLButtonElement, clientX: number, detail = 1) =>
  chart.dispatchEvent(new MouseEvent('click', { clientX, detail }));

let seeks: { timestamp?: number; mode?: string }[];
let unsubscribe: () => void;

beforeEach(() => {
  document.body.replaceChildren();
  series = [trend()];
  seeks = [];
  unsubscribe?.();
  unsubscribe = eventBus.on('timeline:navigate-to', (detail) => {
    seeks.push({ timestamp: detail.timestamp, mode: detail.mode });
  });
});

describe('governor-trends', () => {
  const pathOf = (element: LitElement, selector: string) =>
    element.shadowRoot?.querySelector(selector)?.getAttribute('d') ?? '';

  it('steps at each reading instead of climbing between two of them', async () => {
    const element = await mount();

    // Flat from one reading to the next, then straight up at the reading itself, and the last
    // level held out to the end of the log.
    expect(pathOf(element, '.trend__line')).toBe(
      'M0.00 30.00 L40.00 30.00 L40.00 18.00 L80.00 18.00 L80.00 3.00 L100 3.00',
    );
    // Nothing unrecorded, so the fill under it is one shape.
    expect(pathOf(element, '.trend__area').match(/M/g)).toHaveLength(1);
  });

  it('leaves the spans the log recorded nothing in unfilled', async () => {
    series = [trend('SOQL queries', [{ startTime: 500, endTime: 700, summary: 'skipped' }])];

    const element = await mount();

    // One shape up to the gap, one from where the log resumed. The line carries across it: a
    // governor total cannot fall.
    expect(pathOf(element, '.trend__area').match(/M/g)).toHaveLength(2);
    expect(pathOf(element, '.trend__line').match(/M/g)).toHaveLength(1);
  });

  it('moves the timeline to the instant clicked on a chart', async () => {
    const element = await mount();

    click(chartOf(element), 60);

    expect(seeks).toEqual([{ timestamp: 600, mode: 'seek' }]);
  });

  it('reads the sample under the pointer without moving the timeline', async () => {
    const element = await mount();
    const chart = chartOf(element);

    chart.dispatchEvent(new MouseEvent('pointermove', { clientX: 40 }));
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector('.trend__value')?.textContent).toContain('40');
    expect(element.shadowRoot?.querySelector('.trend__cursor')).not.toBeNull();
    expect(seeks).toEqual([]);
  });

  it('steps the cursor with the arrow keys and seeks it with Enter', async () => {
    const element = await mount();
    const chart = chartOf(element);

    chart.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    chart.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    chart.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    // Two steps of a seek window (2%) across a 1,000ns log.
    expect(seeks).toEqual([{ timestamp: 40, mode: 'seek' }]);
  });

  it('keeps an arrow-key cursor when the pointer leaves the chart', async () => {
    const element = await mount();
    const chart = chartOf(element);

    chart.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    chart.dispatchEvent(new MouseEvent('pointerleave'));
    chart.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(seeks).toEqual([{ timestamp: 20, mode: 'seek' }]);
  });

  it('holds the cursor inside the log at either end', async () => {
    const element = await mount();
    const chart = chartOf(element);

    chart.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    chart.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));

    expect(seeks).toEqual([{ timestamp: 0, mode: 'seek' }]);
  });

  it('seeks the last sample when no cursor has been placed', async () => {
    const element = await mount();

    chartOf(element).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(seeks).toEqual([{ timestamp: 800, mode: 'seek' }]);
  });

  it('reads the cursor when a click carries no coordinates', async () => {
    const element = await mount();
    const chart = chartOf(element);

    press(chart, 'ArrowRight');
    click(chart, 0, 0);

    expect(seeks).toEqual([{ timestamp: 20, mode: 'seek' }]);
  });

  it('answers the last sample when a click carries neither coordinates nor a cursor', async () => {
    const element = await mount();

    click(chartOf(element), 0, 0);

    // x 0 is the log's start, which is never where a limit stands highest.
    expect(seeks).toEqual([{ timestamp: 800, mode: 'seek' }]);
  });

  it('holds a stepped cursor against a pointer on another chart', async () => {
    series = [trend(), trend('DML statements')];
    const element = await mount();
    const [first, second] = [chartOf(element), chartOf(element, 1)];

    press(first, 'ArrowRight');
    // The pointer rests on the second chart: its hover is not this chart's cursor.
    hover(second, 40);
    press(first, 'Enter');

    expect(seeks).toEqual([{ timestamp: 20, mode: 'seek' }]);

    // And losing that hover leaves the stepped cursor where it was.
    second.dispatchEvent(new MouseEvent('pointerleave'));
    press(first, 'Enter');

    expect(seeks).toEqual([
      { timestamp: 20, mode: 'seek' },
      { timestamp: 20, mode: 'seek' },
    ]);
  });

  it('keeps stepping while the pointer rests on the chart', async () => {
    const element = await mount();
    const chart = chartOf(element);

    hover(chart, 40);
    press(chart, 'ArrowRight');
    press(chart, 'ArrowRight');
    press(chart, 'Enter');

    // Two steps on from the hover, not the hover answered twice.
    expect(seeks).toEqual([{ timestamp: 440, mode: 'seek' }]);
  });

  it('leaves one chart reading at a time after a click', async () => {
    series = [trend(), trend('DML statements')];
    const element = await mount();
    const [first, second] = [chartOf(element), chartOf(element, 1)];

    hover(first, 30);
    click(first, 30);
    first.dispatchEvent(new MouseEvent('pointerleave'));
    hover(second, 40);
    await element.updateComplete;

    expect(element.shadowRoot?.querySelectorAll('.trend__cursor')).toHaveLength(1);
  });

  it('steps on from the sample Enter answered', async () => {
    const element = await mount();
    const chart = chartOf(element);

    press(chart, 'Enter');
    press(chart, 'ArrowLeft');
    press(chart, 'Enter');

    // One step back from the last sample, not from the log's start.
    expect(seeks).toEqual([
      { timestamp: 800, mode: 'seek' },
      { timestamp: 780, mode: 'seek' },
    ]);
  });

  it('drops the cursor when another log arrives', async () => {
    const element = await mount();

    press(chartOf(element), 'ArrowRight');
    (element as unknown as { logStore: LogStore }).logStore = aLog();
    // The new log's series lands some microtasks after its render; a task outlasts them.
    await new Promise((resolve) => setTimeout(resolve));
    await element.updateComplete;
    press(chartOf(element), 'Enter');

    // The label repeats across logs, so a kept cursor would seek the old point.
    expect(seeks).toEqual([{ timestamp: 800, mode: 'seek' }]);
  });

  it('ignores a held Enter, so the flame chart is not re-zoomed', async () => {
    const element = await mount();

    press(chartOf(element), 'Enter', { repeat: true });

    expect(seeks).toEqual([]);
  });

  // A button, so the focus ring only shows for keyboard focus, never a click.
  it('gives every chart keyboard reach', async () => {
    const element = await mount();

    expect(chartOf(element).tagName).toBe('BUTTON');
  });

  describe('a metric the log reported no limit for', () => {
    beforeEach(() => {
      series = [{ ...trend(), limit: 0, finalRatio: 0 }];
    });

    // The whole-log figure is the peak, so a denominator would read "90 of 90".
    it('names no denominator until the cursor names a moment', async () => {
      const element = await mount();

      expect(element.shadowRoot?.querySelector('.trend__limit')?.textContent?.trim()).toBe('');
    });

    it('reads the sample under the cursor against the log\'s own peak, spelled "of"', async () => {
      const element = await mount();

      chartOf(element).dispatchEvent(new MouseEvent('pointermove', { clientX: 40 }));
      await element.updateComplete;

      expect(element.shadowRoot?.querySelector('.trend__limit')?.textContent?.trim()).toBe('of 90');
    });

    it('drops the 80% guide and the severity colour', async () => {
      const element = await mount();

      expect(element.shadowRoot?.querySelector('.trend__guide')).toBeNull();
      expect(element.shadowRoot?.querySelector('.trend--level')).not.toBeNull();
      expect(element.shadowRoot?.querySelector('.trend--danger')).toBeNull();
    });

    it('still draws the shape', async () => {
      const element = await mount();

      expect(element.shadowRoot?.querySelector('.trend__line')?.getAttribute('d')).toBeTruthy();
    });

    it('names the peak rather than a share of a limit', async () => {
      const element = await mount();

      expect(chartOf(element).getAttribute('aria-label')).toContain('no limit reported');
    });
  });

  describe('the figure carries its tier', () => {
    const tierOf = async (finalRatio: number, limit = 100) => {
      series = [{ ...trend(), finalRatio, limit }];
      const element = await mount();
      const classes = element.shadowRoot?.querySelector('.trend__value')?.classList ?? [];
      return [...classes].find((name) => name.startsWith('trend--')) ?? null;
    };

    it('reads safe below the warn threshold', async () => {
      expect(await tierOf(79)).toBe('trend--safe');
    });

    it('warns from the threshold', async () => {
      expect(await tierOf(80)).toBe('trend--warn');
    });

    it('reads danger at the limit', async () => {
      expect(await tierOf(100)).toBe('trend--danger');
    });

    // No limit, so no tier to report against.
    it('takes none where the log reported no limit', async () => {
      expect(await tierOf(90, 0)).toBeNull();
    });
  });
});

describe('governor-trends with no usage', () => {
  beforeEach(() => {
    document.body.replaceChildren();
    series = [];
  });

  const note = (element: LitElement) => element.shadowRoot?.querySelector('.note')?.textContent;

  it('says the log recorded no governor usage', async () => {
    expect(note(await mount())).toBe(NO_GOVERNOR_USAGE_TEXT);
  });

  it('names the level that would record it when the log was captured below it', async () => {
    const gap = findLevelGap('limits', { apexProfiling: 'NONE' }, { apexProfiling: 'NONE' });

    expect(note(await mount(Object.assign(aLog(), { levelGap: () => gap })))).toBe(
      describeLevelGap(gap),
    );
  });
});
