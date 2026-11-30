/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 *
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { render } from 'lit';

import { bar, type BarOptions } from '../cells.js';

function draw(value: number, total: number, options?: BarOptions) {
  const host = document.createElement('div');
  render(bar(value, total, options), host);
  return {
    text: host.firstElementChild?.textContent,
    bar: host.firstElementChild?.getAttribute('style'),
    elements: host.querySelectorAll('*').length,
  };
}

describe('bar', () => {
  it('shows the value and its share in one cell of three elements', () => {
    expect(draw(25, 200)).toEqual({
      text: '25.00(12.50%)',
      bar: 'background-size: 12.5% 100%',
      elements: 3,
    });
  });

  it('draws a hairline for a share that rounds to nothing', () => {
    expect(draw(1, 100_000)).toEqual({
      text: '1.00(0.00%)',
      bar: 'background-size: 1% 100%',
      elements: 3,
    });
  });

  it('draws no bar for a zero value, a zero total or a negative value', () => {
    expect([draw(0, 100), draw(5, 0), draw(-5, 100)]).toEqual([
      { text: '0.00(0.00%)', bar: 'background-size: 0% 100%', elements: 3 },
      { text: '5.00(0.00%)', bar: 'background-size: 0% 100%', elements: 3 },
      { text: '-5.00(-5.00%)', bar: 'background-size: 0% 100%', elements: 3 },
    ]);
  });

  it('draws past the full width for a value above its total, and shows the real share', () => {
    expect(draw(150, 100)).toEqual({
      text: '150.00(150.00%)',
      bar: 'background-size: 150% 100%',
      elements: 3,
    });
  });

  it('shows a whole count with no share when asked, in two elements', () => {
    expect(draw(300, 1200, { precision: 0, percent: false })).toEqual({
      text: '300',
      bar: 'background-size: 25% 100%',
      elements: 2,
    });
  });
});
