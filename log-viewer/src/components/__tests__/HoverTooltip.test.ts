/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 *
 * @jest-environment jsdom
 */
import { beforeEach, describe, expect, it } from '@jest/globals';

import type { HoverTooltip } from '../HoverTooltip.js';
import '../HoverTooltip.js';

const rect = (left: number, top: number, width = 20, height = 20) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

describe('hover-tooltip', () => {
  let tip: HoverTooltip;

  beforeEach(() => {
    // jsdom has no popover API and lays nothing out.
    HTMLElement.prototype.showPopover = () => {};
    HTMLElement.prototype.hidePopover = () => {};
    Object.assign(window, { innerWidth: 1000, innerHeight: 600 });
    tip = document.createElement('hover-tooltip');
    document.body.append(tip);
    tip.getBoundingClientRect = () => rect(0, 0, 100, 30);
  });

  const place = () => [tip.style.left, tip.style.top];

  it.each([
    ['centred, flush below the element', rect(400, 100), ['360px', '120px']],
    ['flush above the element when there is no room below', rect(400, 560), ['360px', '530px']],
    ['inside the window at the left edge', rect(0, 100), ['8px', '120px']],
    ['inside the window at the right edge', rect(980, 100), ['892px', '120px']],
    ['inside the window at the top edge', rect(400, 10, 20, 580), ['360px', '8px']],
  ])('shows the text %s', (_, anchor, at) => {
    tip.show(anchor, 'Reset levels');

    expect([tip.open, tip.textContent, ...place()]).toEqual([true, 'Reset levels', ...at]);
  });

  it('keeps its full width after a tooltip at the right edge, where it would wrap narrow', () => {
    tip.getBoundingClientRect = () => rect(0, 0, tip.style.left === '0px' ? 100 : 40, 30);
    tip.show(rect(980, 100), 'First');

    tip.show(rect(400, 100), 'Second');

    expect(place()).toEqual(['360px', '120px']);
  });
});
