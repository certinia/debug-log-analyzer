/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 */

import { afterEach, beforeEach, vi } from 'vitest';
import { resetMocks } from './mocks/vscode.js';

// Reset mock state before each test
beforeEach(() => {
  resetMocks();
});

// Clear all mocks after each test
afterEach(() => {
  vi.clearAllMocks();
});
