/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeHost } from '#test-helpers/fakeHost.js';
import { DelayController } from '../DelayController.js';

describe('DelayController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setup() {
    const host = fakeHost();
    const delay = new DelayController(host, 150);
    host.connect();
    return { host, delay };
  }

  it('drops a waiting callback on a cancel, or when the host leaves', () => {
    const { host, delay } = setup();
    const run = vi.fn();
    delay.schedule(run);
    delay.cancel();
    delay.schedule(run);
    host.disconnect();
    vi.advanceTimersByTime(150);

    expect(run).not.toHaveBeenCalled();
  });
});
