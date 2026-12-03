/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 */
import { describe, expect, it, vi } from 'vitest';

// The header and the inspector pull in every grid, which this suite does not need.
vi.mock('../AppHeader.js', () => ({}));
vi.mock('../../../components/LogInspector.js', () => ({}));
vi.mock('#core/messaging/VSCodeExtensionMessenger.js', () => ({
  vscodeMessenger: { request: vi.fn(() => new Promise(() => {})), send: vi.fn() },
  VSCodeExtensionMessenger: { listen: vi.fn(() => () => {}) },
}));

import type { LogViewer } from '../LogViewer.js';
import '../LogViewer.js';

/** `_logStatus` is private, so an intersection with it reduces to `never`. */
function statusOf(el: LogViewer): string {
  return (el as unknown as { _logStatus: string })._logStatus;
}

const MINIMAL_LOG = [
  '61.0 APEX_CODE,FINEST',
  '12:00:00.0 (0)|EXECUTION_STARTED',
  '12:00:00.1 (100)|EXECUTION_FINISHED',
].join('\n');

async function mount(): Promise<LogViewer> {
  const el = document.createElement('log-viewer') as LogViewer;
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

describe('a log that could not be read', () => {
  it('reports a failed load rather than an empty log', async () => {
    const el = await mount();

    // `fetch` is unavailable in jsdom, so the read fails the way a missing file does.
    await el._handleLogFetch({ logUri: 'memfs:/gone.log' });

    expect(statusOf(el)).toBe('failed');
    expect(el.logProblems?.map((problem) => problem.summary)).toEqual(['Could not read log']);
  });

  it('does not treat a parsed log as failed', async () => {
    const el = await mount();

    await el._handleLogFetch({ logData: MINIMAL_LOG });

    expect(statusOf(el)).toBe('ready');
  });

  // An empty body is still the log: fetching the URI instead fails where the webview cannot read it.
  it('loads an empty log body without reading the log URI', async () => {
    const el = await mount();

    await el._handleLogFetch({ logUri: 'memfs:/unreadable.log', logData: '' });

    expect({ status: statusOf(el), problems: el.logProblems }).toEqual({
      status: 'ready',
      problems: [],
    });
  });

  it('paints the region empty, so its first text is a change a reader is told about', async () => {
    const el = document.createElement('log-viewer') as LogViewer;
    document.body.appendChild(el);
    // `performUpdate` is protected; rendering synchronously is what shows the first paint.
    (el as unknown as { performUpdate: () => void }).performUpdate();

    expect(el.shadowRoot?.querySelector('[role="status"]')?.textContent?.trim()).toBe('');
  });

  it('announces the load, since every placeholder is hidden from a reader', async () => {
    const el = await mount();
    // The region fills the pass after its first paint.
    await el.updateComplete;

    const region = el.shadowRoot?.querySelector('[role="status"]');
    expect(region?.getAttribute('aria-live')).toBe('polite');
    expect(region?.textContent?.trim()).toBe('Loading log');

    await el._handleLogFetch({ logData: MINIMAL_LOG });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('[role="status"]')?.textContent?.trim()).toBe('Log loaded');
  });

  it('announces a load that failed, which is otherwise silent', async () => {
    const el = await mount();

    await el._handleLogFetch({ logUri: 'memfs:/gone.log' });
    await el.updateComplete;

    expect(el.shadowRoot?.querySelector('[role="status"]')?.textContent?.trim()).toBe(
      'The log could not be loaded',
    );
  });
});
