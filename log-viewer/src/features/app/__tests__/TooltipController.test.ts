/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 *
 * @jest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import type { HoverTooltip } from '../../../components/HoverTooltip.js';
import { TooltipController } from '../TooltipController.js';
import { fakeHost, type FakeHost } from '#test-helpers/fakeHost.js';

function make(html: string): HTMLElement {
  document.body.insertAdjacentHTML('beforeend', html);
  return document.body.lastElementChild as HTMLElement;
}

const tip = (): HoverTooltip | null => document.querySelector('hover-tooltip');
const shown = (): string | null => (tip()?.open ? (tip()?.textContent ?? '') : null);

const move = (el: Element) =>
  el.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, composed: true }));
const key = (k: string) => {
  const event = new KeyboardEvent('keydown', { key: k, cancelable: true, bubbles: true });
  document.dispatchEvent(event);
  return event;
};
// A keyup goes to the element focused when the key is let go.
const keyUp = (k: string, target: EventTarget = document.activeElement ?? document) =>
  target.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true, composed: true }));
// What Tab does: the keydown, the focus move, then the keyup.
const tab = (el: HTMLElement) => {
  key('Tab');
  el.focus();
  keyUp('Tab', el);
};
// MutationObserver callbacks run as microtasks.
const flush = () => Promise.resolve();
const rest = (el: Element) => {
  move(el);
  jest.advanceTimersByTime(500);
};
const hover = (html = '<button title="Reset levels"></button>'): HTMLElement => {
  const el = make(html);
  rest(el);
  return el;
};
const leavePage = () => document.documentElement.dispatchEvent(new MouseEvent('pointerleave'));
const blurWindow = () => window.dispatchEvent(new Event('blur'));
const tabAndWait = (el: HTMLElement) => {
  tab(el);
  jest.advanceTimersByTime(500);
};
const msUntilShown = (text: string): number => {
  for (let ms = 0; ms <= 1000; ms++) {
    jest.advanceTimersByTime(ms === 0 ? 0 : 1);
    if (shown() === text) {
      return ms;
    }
  }
  return Number.POSITIVE_INFINITY;
};

// jsdom has no isContentEditable; a browser reads it from the attribute.
Object.defineProperty(HTMLElement.prototype, 'isContentEditable', {
  get(this: HTMLElement) {
    return this.getAttribute('contenteditable') === 'true';
  },
});

describe('TooltipController', () => {
  let host: FakeHost;
  let away: HTMLElement;

  beforeEach(() => {
    jest.useFakeTimers();
    // jsdom has no popover API.
    HTMLElement.prototype.showPopover = () => {};
    HTMLElement.prototype.hidePopover = () => {};
    host = fakeHost();
    new TooltipController(host);
    host.connect();
    away = make('<div></div>');
  });

  afterEach(() => {
    host.disconnect();
    document.body.innerHTML = '';
    jest.useRealTimers();
  });

  it('shows the title once the pointer rests on the element, keeping the native tooltip away', () => {
    const button = make('<button title="Reset levels"></button>');

    move(button);

    expect([button.getAttribute('title'), msUntilShown('Reset levels')]).toEqual(['', 500]);
  });

  it.each([
    ['an icon is named by the title', '<button title="T"></button>', ['T', null]],
    ['text is described by the title', '<span title="T">a</span>', [null, 'T']],
    [
      'an aria-label stays, and the title describes',
      '<i title="T" aria-label="L"></i>',
      ['L', 'T'],
    ],
    [
      'an aria-labelledby stays, and the title describes',
      '<i title="T" aria-labelledby="x"></i>',
      [null, 'T'],
    ],
    ['an aria-description stays', '<span title="T" aria-description="D">a</span>', [null, 'D']],
    [
      'an aria-describedby stays',
      '<i title="T" aria-label="L" aria-describedby="x"></i>',
      ['L', null],
    ],
  ])('while it shows, %s', (_, html, nameAndDescription) => {
    const el = make(html);

    move(el);

    expect([el.getAttribute('aria-label'), el.getAttribute('aria-description')]).toEqual(
      nameAndDescription,
    );
  });

  it('gives the title back once the pointer has left', () => {
    const button = hover();

    move(away);
    jest.advanceTimersByTime(99);
    expect(shown()).toBe('Reset levels');
    jest.advanceTimersByTime(1);

    expect(shown()).toBeNull();
    expect(button.getAttribute('title')).toBe('Reset levels');
    expect(button.hasAttribute('aria-label')).toBe(false);
  });

  it('ends once the pointer has left, however much it keeps moving', () => {
    const button = hover();

    move(away);
    for (let i = 0; i < 5; i++) {
      jest.advanceTimersByTime(20);
      move(away);
    }

    expect(shown()).toBeNull();
    expect(button.getAttribute('title')).toBe('Reset levels');
  });

  it('stays when the pointer comes back before the leave delay ends', () => {
    const button = hover();

    move(away);
    jest.advanceTimersByTime(50);
    move(button);
    jest.advanceTimersByTime(1000);

    expect(shown()).toBe('Reset levels');
  });

  it('never shows a pending tooltip once the pointer has left', () => {
    const button = make('<button title="Reset levels"></button>');
    move(button);
    jest.advanceTimersByTime(450);

    move(away);
    jest.advanceTimersByTime(60);

    expect(shown()).toBeNull();
    expect(button.getAttribute('title')).toBe('Reset levels');
  });

  it('stays while the pointer moves over the element children or onto the tooltip', () => {
    const button = hover('<button title="Reset levels"><span>↺</span></button>');

    move(button.querySelector('span') as Element);
    move(away);
    move(tip() as Element);
    jest.advanceTimersByTime(1000);

    expect(shown()).toBe('Reset levels');
  });

  it.each([
    ['at once while the pointer scans a toolbar', 500, 0, 0],
    // The tooltip hides 100 ms after the pointer leaves.
    ['at once when the last tooltip hid 299 ms ago', 500, 100 + 299, 0],
    ['after the full delay once the last tooltip hid 300 ms ago', 500, 100 + 300, 500],
    ['after the full delay when the last tooltip never showed', 200, 0, 500],
  ])('shows the next tooltip %s', (_, restedMs, awayMs, waitMs) => {
    const first = make('<button title="Columns"></button>');
    const second = make('<button title="Export to CSV"></button>');
    move(first);
    jest.advanceTimersByTime(restedMs);
    move(away);
    jest.advanceTimersByTime(awayMs);

    move(second);

    expect([msUntilShown('Export to CSV'), first.getAttribute('title')]).toEqual([
      waitMs,
      'Columns',
    ]);
  });

  it('shows the innermost title, and empties only that one', () => {
    const outer = make('<div title="Outer"><span title="Inner">a</span><i>b</i></div>');
    const inner = outer.querySelector('span') as Element;
    const state = () => [shown(), outer.getAttribute('title'), inner.getAttribute('title')];
    rest(inner);
    const onInner = state();

    move(outer.querySelector('i') as Element);
    jest.advanceTimersByTime(0);
    const onOuter = state();
    move(away);
    jest.advanceTimersByTime(100);

    expect({ onInner, onOuter, away: state() }).toEqual({
      onInner: ['Inner', 'Outer', ''],
      onOuter: ['Outer', '', 'Inner'],
      away: [null, 'Outer', 'Inner'],
    });
  });

  it.each([
    ['hides on pointerdown', new Event('pointerdown'), null],
    ['hides on wheel', new Event('wheel'), null],
    ['hides on scroll', new Event('scroll'), null],
    ['hides on ArrowDown', new KeyboardEvent('keydown', { key: 'ArrowDown' }), null],
    ['stays on Shift', new KeyboardEvent('keydown', { key: 'Shift' }), 'Reset levels'],
  ])('%s, keeping the title away until the pointer leaves', (_, event, stays) => {
    const button = hover();

    button.dispatchEvent(event);

    expect([shown(), button.getAttribute('title')]).toEqual([stays, '']);
  });

  it('takes the Escape that closes a tooltip, and only that one', () => {
    hover();

    expect(key('Escape').defaultPrevented).toBe(true);
    expect(key('Escape').defaultPrevented).toBe(false);
  });

  it.each([
    ['the window loses focus', blurWindow, 'Reset levels'],
    ['the pointer leaves the page', leavePage, 'Reset levels'],
    [
      'the pointer leaves the page in the task the app sets a title',
      (button: Element) => {
        button.setAttribute('title', 'New');
        leavePage();
      },
      'New',
    ],
  ])('ends when %s, and shows again once the pointer rests on the element', (_, leave, title) => {
    const button = hover();

    leave(button);
    const ended = [shown(), button.getAttribute('title')];
    rest(button);

    expect([...ended, shown()]).toEqual([null, title, title]);
  });

  it('stays when the pointer leaves an element inside the page', () => {
    hover();

    away.dispatchEvent(new MouseEvent('pointerleave'));

    expect(shown()).toBe('Reset levels');
  });

  it('shows nothing for an element removed before the delay ends', () => {
    const button = make('<button title="Reset levels"></button>');
    move(button);

    button.remove();
    jest.advanceTimersByTime(500);

    expect(shown()).toBeNull();
  });

  it.each([
    ['changes', (el: Element) => el.setAttribute('title', 'New'), 'New', 'New', 'New'],
    [
      'changes twice in one task',
      (el: Element) => {
        el.setAttribute('title', 'Mid');
        el.setAttribute('title', 'New');
      },
      'New',
      'New',
      'New',
    ],
    ['empties', (el: Element) => el.setAttribute('title', ''), null, null, ''],
    ['removes', (el: Element) => el.removeAttribute('title'), null, null, null],
  ])(
    'follows a title the app %s while it shows, and gives back what the app set',
    async (_, change, shownWhile, nameWhile, titleAfter) => {
      const button = hover('<button title="Old"></button>');

      change(button);
      await flush();
      const whileShowing = [
        shown(),
        button.getAttribute('title'),
        button.getAttribute('aria-label'),
      ];
      move(away);
      jest.advanceTimersByTime(100);

      expect([...whileShowing, button.getAttribute('title')]).toEqual([
        shownWhile,
        '',
        nameWhile,
        titleAfter,
      ]);
    },
  );

  it('finds a title inside a shadow root', () => {
    const host = make('<div></div>');
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<button title="Show 2 more"></button>';

    rest(root.querySelector('button') as Element);

    expect(shown()).toBe('Show 2 more');
  });

  it('gives every title back when the viewer goes', () => {
    const button = make('<button title="Reset levels"></button>');
    move(button);

    host.disconnect();
    jest.advanceTimersByTime(500);

    expect(button.getAttribute('title')).toBe('Reset levels');
    expect(tip()).toBeNull();
  });

  describe('keyboard focus', () => {
    it('shows the title once a key has moved focus onto the element', () => {
      const button = make('<button title="Reset levels"></button>');

      tab(button);

      expect(msUntilShown('Reset levels')).toBe(500);
    });

    it('follows focus between buttons in one shadow root, giving each title back', () => {
      const host = make('<div></div>');
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = '<button title="Dock left"></button><button title="Dock bottom"></button>';
      const left = root.firstElementChild as HTMLElement;
      const bottom = root.lastElementChild as HTMLElement;
      tabAndWait(left);

      tabAndWait(bottom);

      expect(shown()).toBe('Dock bottom');
      expect(left.getAttribute('title')).toBe('Dock left');
    });

    it('shows the title of a titled ancestor, across a shadow root', () => {
      const host = make('<div title="Filter by Namespace"></div>');
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = '<button></button>';

      tabAndWait(root.firstElementChild as HTMLElement);

      expect(shown()).toBe('Filter by Namespace');
    });

    it.each([
      [
        'a key that moves nothing',
        (button: HTMLElement) => {
          button.focus();
          key('ArrowDown');
          keyUp('ArrowDown');
        },
      ],
      [
        'a keyup whose keydown the workbench took, as when the window comes back',
        (button: HTMLElement) => {
          button.focus();
          keyUp('1');
        },
      ],
      [
        'a keyup whose keydown came before the window lost focus',
        (button: HTMLElement) => {
          key('x');
          blurWindow();
          button.focus();
          keyUp('x');
        },
      ],
    ])('shows nothing for focus a click gave, on %s', (_, press) => {
      const button = make('<button title="Reset levels"></button>');

      press(button);
      jest.advanceTimersByTime(500);

      expect([shown(), button.getAttribute('title')]).toEqual([null, 'Reset levels']);
    });

    it('ends when a script moves focus away, and gives the title back', () => {
      const button = make('<button title="Reset levels"></button>');
      const grid = make('<div tabindex="0"></div>');
      tabAndWait(button);

      grid.focus();

      expect([shown(), button.getAttribute('title')]).toEqual([null, 'Reset levels']);
    });

    it.each([
      '<input title="Find">',
      '<input type="checkbox" title="Find">',
      '<textarea title="Find"></textarea>',
      '<select title="Find"></select>',
      '<div contenteditable="true" tabindex="0" title="Find"></div>',
    ])('shows nothing over a form field in a shadow root, as vscode-textfield has: %s', (html) => {
      const root = make('<div></div>').attachShadow({ mode: 'open' });
      root.innerHTML = html;
      const field = root.firstElementChild as HTMLElement;

      tabAndWait(field);

      expect([shown(), field.getAttribute('title')]).toEqual([null, 'Find']);
    });

    it.each([
      ['moves over untitled space', () => move(away)],
      ['leaves the page', leavePage],
    ])('stays when the pointer %s', (_, leave) => {
      const button = make('<button title="Reset levels"></button>');
      tabAndWait(button);

      leave();
      jest.advanceTimersByTime(1000);

      expect(shown()).toBe('Reset levels');
    });

    it('stays when the pointer only nudges on the title it rests on, keeping that title away', () => {
      const parked = make('<button title="Columns"></button>');
      const next = make('<button title="Export to CSV"></button>');
      rest(parked);

      tabAndWait(next);
      rest(parked);

      expect([shown(), parked.getAttribute('title')]).toEqual(['Export to CSV', '']);
    });

    it('gives a title a nudge kept away back once the pointer leaves it', () => {
      const parked = make('<button title="Columns"></button>');
      const button = make('<button title="Reset levels"></button>');
      rest(parked);
      tabAndWait(button);
      key('Escape');

      move(parked);
      move(away);

      expect([shown(), parked.getAttribute('title')]).toEqual([null, 'Columns']);
    });

    it.each([
      ['another title', 'Columns'],
      ['the element', 'Reset levels'],
    ])('gives way to the pointer on %s, so only the pointer leaving ends it', (_, title) => {
      const button = make('<button title="Reset levels"></button>');
      const other = make('<button title="Columns"></button>');
      tabAndWait(button);

      rest(title === 'Columns' ? other : button);
      button.blur();
      const shownAfterBlur = shown();
      move(away);
      jest.advanceTimersByTime(100);

      expect([shownAfterBlur, shown(), button.getAttribute('title')]).toEqual([
        title,
        null,
        'Reset levels',
      ]);
    });

    it('gives the title back when a key closes it', () => {
      const button = make('<button title="Reset levels"></button>');
      tabAndWait(button);

      key('Escape');

      expect([shown(), button.getAttribute('title')]).toEqual([null, 'Reset levels']);
    });
  });
});
