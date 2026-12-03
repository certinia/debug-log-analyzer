/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ResizeController } from '../ResizeController.js';
import { fakeHost } from '#test-helpers/fakeHost.js';

type Callback = (entries: ResizeObserverEntry[]) => void;

const built: Array<{
  callback: Callback;
  observed: Element[];
  /** What the observer watches now, as a real one would. */
  watching: Set<Element>;
  disconnects: number;
}> = [];

function stubResizeObserver(): void {
  built.length = 0;
  (globalThis as unknown as Record<string, unknown>).ResizeObserver = class {
    private readonly _record: (typeof built)[number];
    constructor(callback: Callback) {
      this._record = { callback, observed: [], watching: new Set(), disconnects: 0 };
      built.push(this._record);
    }
    observe(element: Element): void {
      this._record.observed.push(element);
      this._record.watching.add(element);
    }
    disconnect(): void {
      this._record.disconnects++;
      this._record.watching.clear();
    }
    unobserve(element: Element): void {
      this._record.watching.delete(element);
    }
  };
}

function entryFor(element: Element, width: number): ResizeObserverEntry {
  return { target: element, contentRect: { width } } as unknown as ResizeObserverEntry;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ResizeController', () => {
  it('observes the host on connect and releases it on disconnect', () => {
    stubResizeObserver();
    const host = fakeHost(document.createElement('div'));
    new ResizeController(host, () => {});

    expect(built).toHaveLength(0);

    host.connect();
    expect(built).toHaveLength(1);
    expect(built[0]?.observed).toEqual([host]);

    host.disconnect();
    expect(built[0]?.disconnects).toBe(1);
  });

  it('hands the callback the entries the observer reported', () => {
    stubResizeObserver();
    const host = fakeHost(document.createElement('div'));
    const widths: number[] = [];
    new ResizeController(host, (entries) => void widths.push(entries[0]?.contentRect.width ?? -1));

    host.connect();
    built[0]?.callback([entryFor(host, 320)]);

    expect(widths).toEqual([320]);
  });

  it('still calls back on an empty report, which a caller may act on', () => {
    stubResizeObserver();
    const host = fakeHost(document.createElement('div'));
    let calls = 0;
    new ResizeController(host, () => void calls++);

    host.connect();
    built[0]?.callback([]);

    expect(calls).toBe(1);
  });

  it('watches an extra element now and again after a re-attach', () => {
    stubResizeObserver();
    const host = fakeHost(document.createElement('div'));
    const box = document.createElement('div');
    const controller = new ResizeController(host, () => {});

    host.connect();
    controller.observe(box);
    host.disconnect();
    host.connect();

    // A box watched only once would stop reporting after the panel is re-attached.
    expect(built[0]?.observed.filter((el) => el === box)).toHaveLength(2);
  });

  it('watches only the elements it was last given, after a re-attach too', () => {
    stubResizeObserver();
    const host = fakeHost(document.createElement('div'));
    const gone = document.createElement('div');
    const kept = document.createElement('div');
    const added = document.createElement('div');
    const controller = new ResizeController(host, () => {});

    host.connect();
    controller.track([gone, kept]);
    controller.track([kept, added]);
    const now = new Set(built[0]?.watching);
    host.disconnect();
    host.connect();

    expect({ now, reattached: built[0]?.watching }).toEqual({
      now: new Set([host, kept, added]),
      reattached: new Set([host, kept, added]),
    });
  });

  // An element observed again is reported again, which an unchanged size alone would not be.
  it('observes a kept element afresh on each track', () => {
    stubResizeObserver();
    const host = fakeHost(document.createElement('div'));
    const kept = document.createElement('div');
    const controller = new ResizeController(host, () => {});

    host.connect();
    controller.track([kept]);
    controller.track([kept]);

    expect(built[0]?.observed.filter((el) => el === kept)).toHaveLength(2);
  });

  it('watches nothing new while the host is detached, until it re-attaches', () => {
    stubResizeObserver();
    const host = fakeHost(document.createElement('div'));
    const box = document.createElement('div');
    const controller = new ResizeController(host, () => {});

    host.connect();
    host.disconnect();
    controller.track([box]);
    const detached = new Set(built[0]?.watching);
    host.connect();

    expect({ detached, reattached: built[0]?.watching }).toEqual({
      detached: new Set(),
      reattached: new Set([host, box]),
    });
  });

  it('re-observes with the same observer after a re-attach', () => {
    stubResizeObserver();
    const host = fakeHost(document.createElement('div'));
    new ResizeController(host, () => {});

    host.connect();
    host.disconnect();
    host.connect();

    expect(built).toHaveLength(1);
    expect(built[0]?.observed).toEqual([host, host]);
  });
});
