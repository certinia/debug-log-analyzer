/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 */
import { afterEach, vi } from 'vitest';

import '#test-helpers/litWarnings.js';

// After each test, not before as `unstubGlobals` does: node tests share imports across files.
afterEach(() => {
  vi.unstubAllGlobals();
});
