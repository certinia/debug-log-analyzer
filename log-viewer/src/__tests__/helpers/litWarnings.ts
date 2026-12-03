/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 */

/** Lit's record of the warnings it has printed, once each per realm. */
export const litWarnings = ((
  globalThis as { litIssuedWarnings?: Set<string> }
).litIssuedWarnings ??= new Set());
// Keep Lit's dev build for its checks; its banner prints again in every test file.
litWarnings.add('dev-mode');
