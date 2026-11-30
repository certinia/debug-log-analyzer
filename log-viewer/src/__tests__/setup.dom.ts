/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 */

/**
 * jsdom implements no layout, so it ships no `ResizeObserver` either. Components that observe
 * their own size construct one on connect, so without this every such suite throws before it can
 * assert anything. A suite that needs to *drive* resizes replaces this with its own stub.
 */
class NoopResizeObserver implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

(globalThis as unknown as Record<string, unknown>).ResizeObserver = NoopResizeObserver;

/**
 * jsdom has no canvas: its `getContext` prints a "not implemented" error with a stack, which
 * `--silent` does not hide, then returns null. Returning null directly keeps the result and
 * drops thousands of stacks from a run.
 */
HTMLCanvasElement.prototype.getContext = (() => null) as HTMLCanvasElement['getContext'];

/**
 * jsdom paces frames at 60 Hz, so every awaited frame costs 16 ms of real time. This keeps its
 * semantics without the wait: one task runs every callback queued for the frame, so a test's
 * frame and a component's frame still resolve together.
 */
const queued = new Map<number, FrameRequestCallback>();
let lastHandle = 0;
const runFrame = (): void => {
  const callbacks = [...queued.values()];
  queued.clear();
  const now = performance.now();
  callbacks.forEach((callback) => callback(now));
};
globalThis.requestAnimationFrame = (callback: FrameRequestCallback): number => {
  queued.set(++lastHandle, callback);
  setTimeout(runFrame, 0);
  return lastHandle;
};
globalThis.cancelAnimationFrame = (handle: number): void => {
  queued.delete(handle);
};
