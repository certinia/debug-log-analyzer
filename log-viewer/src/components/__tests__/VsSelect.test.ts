/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 *
 * @jest-environment jsdom
 */
import { afterEach, describe, expect, it, jest } from '@jest/globals';

// What vscode-single-select needs that jsdom lacks.
HTMLElement.prototype.attachInternals = function () {
  return { setFormValue() {}, setValidity() {}, form: null } as unknown as ElementInternals;
};
Object.defineProperty(HTMLElement.prototype, 'innerText', {
  get(this: HTMLElement) {
    return this.textContent ?? '';
  },
});
HTMLElement.prototype.showPopover = function () {};
HTMLElement.prototype.hidePopover = function () {};

import '#vscode-elements/vscode-option.js';
import type { VscodeScrollable } from '#vscode-elements/vscode-scrollable.js';
import { OPT_HEIGHT } from '@vscode-elements/elements/dist/includes/vscode-select/vscode-select-base.js';
import type { VsSelect } from '../VsSelect.js';
import '../VsSelect.js';

const TYPES = ['All', 'DML_BEGIN', 'METHOD_ENTRY', 'METHOD_EXIT'];

async function mount(
  attrs: Record<string, string> = {},
  selected = 'All',
  {
    types = TYPES,
    disabled = [],
    descriptions = {},
  }: { types?: string[]; disabled?: string[]; descriptions?: Record<string, string> } = {},
): Promise<{ el: VsSelect; changes: string[] }> {
  const el = document.createElement('vs-select') as VsSelect;
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  for (const type of types) {
    const option = document.createElement('vscode-option');
    option.textContent = type;
    option.selected = type === selected;
    option.disabled = disabled.includes(type);
    option.description = descriptions[type] ?? '';
    el.append(option);
  }
  document.body.append(el);
  // The options reach the select on slotchange, a task after the first render.
  await el.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;
  const changes: string[] = [];
  el.addEventListener('change', () => changes.push(el.value));
  return { el, changes };
}

function option(el: VsSelect, label: string): HTMLElement {
  const found = [...(el.shadowRoot?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])].find(
    (li) => li.textContent?.trim() === label,
  );
  if (!found) {
    throw new Error(`no option ${label}`);
  }
  return found;
}

async function pick(el: VsSelect, label: string): Promise<void> {
  el.open = true;
  await el.updateComplete;
  option(el, label).click();
  await el.updateComplete;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('vs-select deselectValue', () => {
  // A combobox, as the Call Tree's Type filter is.
  const filter = { deselectValue: 'All', combobox: '' };

  it('goes back to the deselect value when the selected option is clicked again', async () => {
    const { el, changes } = await mount(filter, 'DML_BEGIN');

    await pick(el, 'DML_BEGIN');

    expect(el.value).toBe('All');
    expect(changes).toEqual(['All']);
  });

  it('goes back to the deselect value on Enter on the selected option', async () => {
    const { el, changes } = await mount(filter, 'DML_BEGIN');
    el.open = true;
    await el.updateComplete;

    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await el.updateComplete;

    expect(el.value).toBe('All');
    expect(changes).toEqual(['All']);
  });

  it('picks a different option as usual', async () => {
    const { el, changes } = await mount(filter, 'DML_BEGIN');

    await pick(el, 'METHOD_ENTRY');

    expect(el.value).toBe('METHOD_ENTRY');
    expect(changes).toEqual(['METHOD_ENTRY']);
  });

  it('keeps the selected option when picked again with no deselect value', async () => {
    const { el } = await mount({}, 'DML_BEGIN');

    await pick(el, 'DML_BEGIN');

    expect(el.value).toBe('DML_BEGIN');
  });
});

describe('vs-select hover', () => {
  async function hoverThenEnter(label: string): Promise<string> {
    const { el } = await mount({}, 'DML_BEGIN', { disabled: ['METHOD_EXIT'] });
    el.open = true;
    await el.updateComplete;

    option(el, label).dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await el.updateComplete;
    return el.value;
  }

  it('picks the hovered option on Enter', async () => {
    expect(await hoverThenEnter('METHOD_ENTRY')).toBe('METHOD_ENTRY');
  });

  it('ignores a hover on a disabled option, so Enter keeps the selection', async () => {
    expect(await hoverThenEnter('METHOD_EXIT')).toBe('DML_BEGIN');
  });
});

describe('vs-select descriptions', () => {
  it('gives each option its description for screen readers, and none to an option without one', async () => {
    const { el } = await mount({}, 'All', { descriptions: { DML_BEGIN: 'Inserts and updates' } });
    el.open = true;
    await el.updateComplete;

    expect(
      Object.fromEntries(
        TYPES.map((type) => [type, option(el, type).getAttribute('aria-description')]),
      ),
    ).toEqual({
      All: null,
      DML_BEGIN: 'Inserts and updates',
      METHOD_ENTRY: null,
      METHOD_EXIT: null,
    });
  });
});

describe('vs-select option rows', () => {
  const rows = (el: VsSelect) =>
    [...(el.shadowRoot?.querySelectorAll('[role="option"]') ?? [])].map((li) => [
      li.textContent?.trim(),
      li.getAttribute('aria-selected'),
    ]);

  it('makes its option rows only while open, and points at a row only then', async () => {
    const { el } = await mount({}, 'DML_BEGIN');
    const state = () => {
      const id = el.shadowRoot
        ?.querySelector('[role="combobox"]')
        ?.getAttribute('aria-activedescendant');
      return {
        rows: rows(el),
        active: id ? el.shadowRoot?.getElementById(id)?.textContent?.trim() : id,
      };
    };

    const closed = state();
    el.open = true;
    await el.updateComplete;
    const open = state();
    el.open = false;
    await el.updateComplete;

    expect({ closed, open, closedAgain: state() }).toEqual({
      closed: { rows: [], active: '' },
      open: {
        rows: [
          ['All', 'false'],
          ['DML_BEGIN', 'true'],
          ['METHOD_ENTRY', 'false'],
          ['METHOD_EXIT', 'false'],
        ],
        active: 'DML_BEGIN',
      },
      closedAgain: { rows: [], active: '' },
    });
  });

  it('opens scrolled to put the selected row at the top', async () => {
    const types = Array.from({ length: 30 }, (_, i) => `TYPE_${i}`);
    const { el } = await mount({}, 'TYPE_20', { types });
    // jsdom has no layout: make the list as tall as its rows, so its scroll clamps as in a browser.
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get(this: HTMLElement) {
        const host = (this.getRootNode() as ShadowRoot).host;
        return host?.localName === 'vscode-scrollable'
          ? host.querySelectorAll('[role="option"]').length * OPT_HEIGHT
          : 0;
      },
    });
    try {
      el.open = true;
      await el.updateComplete;

      const list = el.shadowRoot?.querySelector<VscodeScrollable>('vscode-scrollable');
      expect(list?.scrollPos).toBe(20 * OPT_HEIGHT);
    } finally {
      delete (HTMLElement.prototype as { scrollHeight?: number }).scrollHeight;
    }
  });

  it('reads no layout to render while closed, and opens its list under the select', async () => {
    const { el } = await mount();
    const read = jest
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(10, 20, 100, 22));
    try {
      el.value = 'DML_BEGIN';
      await el.updateComplete;
      const closedReads = read.mock.contexts.filter((self) => self === el).length;
      el.open = true;
      await el.updateComplete;

      const { width, left, top } =
        el.shadowRoot?.querySelector<HTMLElement>('.dropdown')?.style ?? {};
      expect({ closedReads, width, left, top }).toEqual({
        closedReads: 0,
        width: '100px',
        left: '10px',
        top: '42px',
      });
    } finally {
      read.mockRestore();
    }
  });

  it('filters its rows as you type, and says so when none match', async () => {
    const { el } = await mount({ combobox: '' });
    const input = el.shadowRoot?.querySelector<HTMLInputElement>('.combobox-input');
    const state = () => ({
      rows: rows(el),
      noOptions: !!el.shadowRoot?.querySelector('.no-options'),
    });
    const type = async (text: string) => {
      if (input) {
        input.value = text;
        input.dispatchEvent(new Event('input'));
      }
      await el.updateComplete;
      return state();
    };

    const some = await type('METHOD');
    const none = await type('zzz');
    el.open = false;
    await el.updateComplete;

    expect({ some, none, closed: state() }).toEqual({
      some: {
        rows: [
          ['METHOD_ENTRY', 'false'],
          ['METHOD_EXIT', 'false'],
        ],
        noOptions: false,
      },
      none: { rows: [], noOptions: true },
      closed: { rows: [], noOptions: false },
    });
  });
});
