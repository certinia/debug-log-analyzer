/*
 * Copyright (c) 2020 Certinia Inc. All rights reserved.
 */

/**
 * Options for formatting durations.
 */
export interface FormatDurationOptions {
  /**
   * If true, omits spaces between values and units (e.g., "5ms" instead of "5 ms").
   * Useful for compact displays like the minimap axis.
   */
  compact?: boolean;
}

/**
 * Formats a duration in nanoseconds into a human-readable string.
 *
 * Automatically selects the most appropriate unit (milliseconds, seconds, or minutes)
 * based on the magnitude of the duration. Applies appropriate precision for each unit.
 *
 * @param ns - The duration in nanoseconds to format
 * @param options - Optional formatting options
 * @returns A formatted string representing the duration with appropriate units:
 * - Milliseconds (ms) for durations < 1000ms (with up to 3 decimal places for sub-ms)
 * - Seconds (s) for durations < 60s
 * - Minutes and seconds (e.g., "2m 30s") for durations ≥ 60s
 *
 * @example
 * ```typescript
 * formatDuration(50000);                      // "0.05 ms"
 * formatDuration(1500000);                    // "1.5 ms"
 * formatDuration(2500000000);                 // "2.5 s"
 * formatDuration(90000000000);                // "1m 30s"
 * formatDuration(50000, { compact: true });   // "0.05ms"
 * ```
 */
export function formatDuration(ns: number, options?: FormatDurationOptions): string {
  const space = options?.compact ? '' : ' ';

  if (!ns) {
    return `0${space}ms`;
  }

  const ms = ns / 1e6;

  if (ms < 1000) {
    // Precision: 3 decimals for sub-ms, 2 for <10ms, 1 for <100ms, 0 for >=100ms
    const precision = ms < 1 ? 1000 : ms < 10 ? 100 : ms < 100 ? 10 : 1;
    return `${round(ms, precision)}${space}ms`;
  }

  const s = ms / 1000;
  if (s < 60) {
    const precision = s < 10 ? 100 : s < 100 ? 10 : 1;
    return `${round(s, precision)}${space}s`;
  }

  const m = Math.floor(s / 60);
  const sec = s % 60;

  if (sec === 0) {
    return `${m}m`;
  }

  const secStr = sec === Math.floor(sec) ? `${sec}s` : `${round(sec, 10)}s`;
  return `${m}m${space}${secStr}`;
}

function round(value: number, precision: number): number {
  return Math.round(value * precision) / precision;
}

/**
 * Formats a time range showing start and end times with an arrow separator.
 *
 * Used by measurement overlay and minimap lens labels for consistent formatting.
 *
 * @param startTimeNs - Start time in nanoseconds
 * @param endTimeNs - End time in nanoseconds
 * @returns Formatted string like "1.2 s → 3.7 s"
 *
 * @example
 * ```typescript
 * formatTimeRange(1200000000, 3700000000);  // "1.2 s → 3.7 s"
 * formatTimeRange(0, 150000000);            // "0 ms → 150 ms"
 * ```
 */
export function formatTimeRange(startTimeNs: number, endTimeNs: number): string {
  return `${formatDuration(startTimeNs)} → ${formatDuration(endTimeNs)}`;
}

/** `part` as a percentage of `whole`, or zero when there is no whole. */
export function sharePercent(part: number, whole: number): number {
  return whole > 0 ? (part / whole) * 100 : 0;
}

/** Whether two sets hold the same members, whatever their order. */
export function sameMembers<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean {
  if (a.size !== b.size) {
    return false;
  }
  for (const member of a) {
    if (!b.has(member)) {
      return false;
    }
  }
  return true;
}

/** A Lit `hasChanged` for a `Set` property: a new set with the same members is no change. */
export function setChanged(value: unknown, oldValue: unknown): boolean {
  return !(value instanceof Set && oldValue instanceof Set && sameMembers(value, oldValue));
}

const integerFormat = new Intl.NumberFormat();

/** Integer → thousand-separated string (e.g. 1572864 → "1,572,864"), for heap/byte values. */
export function formatInteger(value: number): string {
  // toLocaleString makes a formatter per call: a find over 500k rows took seconds.
  return integerFormat.format(Math.round(value));
}

/**
 * Byte count → compact string (e.g. 5400000 → "5.4 MB"), for places too narrow
 * for the full figure. Decimal units, because the platform states the heap limit
 * as 6 MB for 6,000,000 bytes.
 */
export function formatByteSize(bytes: number): string {
  const magnitude = Math.abs(bytes);
  if (magnitude >= 1_000_000) {
    return `${(bytes / 1_000_000).toLocaleString(undefined, { maximumFractionDigits: 1 })} MB`;
  }
  if (magnitude >= 1_000) {
    return `${(bytes / 1_000).toLocaleString(undefined, { maximumFractionDigits: 1 })} KB`;
  }
  return `${formatInteger(bytes)} bytes`;
}

/**
 * Formats milliseconds-since-midnight to `HH:MM:SS.mmm` wall-clock time string.
 *
 * @param ms - Milliseconds since midnight (0–86,400,000)
 * @returns Formatted time string like "14:30:05.122"
 */
export function formatWallClockTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const millis = Math.round(ms % 1000);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600) % 24;

  return (
    String(hours).padStart(2, '0') +
    ':' +
    String(minutes).padStart(2, '0') +
    ':' +
    String(seconds).padStart(2, '0') +
    '.' +
    String(millis).padStart(3, '0')
  );
}

/**
 * Computes the wall-clock time (ms since midnight) for any event given:
 * - The wall-clock start time of the log (from ApexLog.startTime)
 * - The nanosecond timestamp of the first event (ApexLog.timestamp)
 * - The nanosecond timestamp of the target event
 *
 * @param startTimeMs - Wall-clock time of the first event, in ms since midnight
 * @param firstTimestampNs - Nanosecond timestamp of the first event
 * @param eventTimestampNs - Nanosecond timestamp of the event to compute
 * @returns Wall-clock time in milliseconds since midnight
 */
export function computeWallClockMs(
  startTimeMs: number,
  firstTimestampNs: number,
  eventTimestampNs: number,
): number {
  return startTimeMs + (eventTimestampNs - firstTimestampNs) / 1_000_000;
}

/** The leftmost index below `length` where `holds` becomes true, or `length` if
 *  it never does. `holds` must be false then true across the run. */
export function firstIndexWhere(length: number, holds: (index: number) => boolean): number {
  let low = 0;
  let high = length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (holds(mid)) {
      high = mid;
    } else {
      low = mid + 1;
    }
  }
  return low;
}

export function debounce<T extends unknown[]>(callBack: (...args: T) => unknown) {
  let requestId: number = 0;

  const cancel = (): void => {
    if (requestId) {
      window.cancelAnimationFrame(requestId);
      requestId = 0;
    }
  };

  return Object.assign(
    (...args: T) => {
      cancel();
      requestId = window.requestAnimationFrame(() => {
        requestId = 0;
        callBack(...args);
      });
    },
    { cancel },
  );
}

/**
 * Resolve true once `element` is on screen.
 *
 * Without a `signal` the promise waits for as long as the element stays off
 * screen, holding its observer. Pass one from a caller that can ask more than
 * once: aborting releases the observer and resolves false.
 */
export async function isVisible(
  element: HTMLElement,
  options?: IntersectionObserverInit,
  signal?: AbortSignal,
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    if (signal?.aborted) {
      resolve(false);
      return;
    }

    const observer = new IntersectionObserver((entries, observerInstance) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          // The signal outlives this call, so the listener goes with the wait.
          signal?.removeEventListener('abort', release);
          resolve(true);
          observerInstance.disconnect();
          return;
        }
      }
    }, options);

    const release = (): void => {
      observer.disconnect();
      resolve(false);
    };
    signal?.addEventListener('abort', release, { once: true });

    observer.observe(element);
  });
}

/** The focused HTML element, looked for inside open shadow roots; null for the body. */
export function deepActiveElement(): HTMLElement | null {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) {
    el = el.shadowRoot.activeElement;
  }
  return el instanceof HTMLElement && el !== document.body ? el : null;
}

/** Whether `el` is an input (of any type), textarea, select or contenteditable element. */
export function isEditable(el: Element): boolean {
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    (el instanceof HTMLElement && el.isContentEditable)
  );
}
