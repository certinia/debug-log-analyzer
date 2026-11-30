/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 */
import type { ReactiveController, ReactiveControllerHost } from 'lit';

import '../../components/HoverTooltip.js';
import type { HoverTooltip } from '../../components/HoverTooltip.js';
import { deepActiveElement, isEditable } from '#core/utility/Util.js';

const SHOW_DELAY_MS = 500;
// A tooltip that follows another this soon shows at once, as the pointer scans a toolbar.
const SKIP_DELAY_MS = 300;
// Long enough for the pointer to cross the gap onto the tooltip.
const LEAVE_DELAY_MS = 100;

const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta']);

interface Stripped {
  // Null once the app removed the title, so it is not put back.
  title: string | null;
  added: 'aria-label' | 'aria-description' | null;
}

/**
 * Shows each `title` as one styled tooltip, on hover or when a key moves focus: VS Code shows
 * this panel's native ones only some of the time. While a title is empty, its text is in the
 * element's own ARIA, not in an `aria-describedby` link to a tooltip that shows late.
 */
export class TooltipController implements ReactiveController {
  private readonly _tip: HoverTooltip = document.createElement('hover-tooltip');
  private readonly _observer = new MutationObserver((records) => this._onTitleChange(records));
  private _listeners: AbortController | null = null;
  private _anchor: Element | null = null;
  private _stripped = new Map<Element, Stripped>();
  private _showTimer: ReturnType<typeof setTimeout> | undefined;
  private _leaveTimer: ReturnType<typeof setTimeout> | undefined;
  private _hiddenAt = Number.NEGATIVE_INFINITY;
  // Set while focus, not the pointer, owns the tooltip, so no pointer leaving ends it.
  private _byFocus = false;
  // Undefined with no keydown since the last keyup or blur, as when the window comes back.
  private _focusAtKeyDown: HTMLElement | null | undefined;
  private _pointerOn: Element | undefined;

  constructor(host: ReactiveControllerHost) {
    host.addController(this);
  }

  hostConnected(): void {
    document.body.append(this._tip);
    this._listeners = new AbortController();
    const { signal } = this._listeners;
    const options = { capture: true, passive: true, signal };
    // A webview frame does not always send `pointerover`, so the target is read from every move.
    document.addEventListener('pointermove', this._onPointerMove, options);
    // Not passive: an Escape that closes a tooltip is consumed, so the tables do not also deselect.
    document.addEventListener('keydown', this._onKeyDown, { capture: true, signal });
    document.addEventListener('keyup', this._onKeyUp, options);
    for (const type of ['pointerdown', 'wheel', 'scroll']) {
      document.addEventListener(type, this._dismiss, options);
    }
    // No capture: it must hear the pointer leave the page, not each element inside it.
    document.documentElement.addEventListener('pointerleave', this._onPointerLeave, {
      passive: true,
      signal,
    });
    window.addEventListener('blur', this._onWindowBlur, { passive: true, signal });
  }

  hostDisconnected(): void {
    this._listeners?.abort();
    this._listeners = null;
    this._end();
    this._tip.remove();
  }

  // Emptied titles count, so a move within a titled ancestor keeps its tooltip.
  private _innermostTitled(path: EventTarget[]): Element | undefined {
    return path.find((node): node is Element => {
      if (!(node instanceof Element)) {
        return false;
      }
      const stripped = this._stripped.get(node);
      return stripped ? stripped.title !== null : !!node.getAttribute('title');
    });
  }

  private readonly _onPointerMove = (event: Event): void => {
    const path = event.composedPath();
    if (path.includes(this._tip)) {
      this._stay();
      return;
    }
    const anchor = this._innermostTitled(path);
    const arrived = anchor !== this._pointerOn;
    this._pointerOn = anchor;
    if (!anchor) {
      this._leave();
      return;
    }
    if (anchor === this._anchor) {
      this._byFocus = false;
      this._stay();
      return;
    }
    // A move that stays on a title whose tooltip went shows none, but keeps the native one away.
    if (!arrived) {
      this._keepAway(anchor);
      this._anchor ??= anchor;
      return;
    }
    this._begin(anchor);
  };

  private readonly _onPointerLeave = (): void => {
    this._pointerOn = undefined;
    if (!this._byFocus) {
      this._end();
    }
  };

  private readonly _onWindowBlur = (): void => {
    this._focusAtKeyDown = undefined;
    this._pointerOn = undefined;
    this._end();
  };

  private readonly _onFocusLost = (): void => {
    if (this._byFocus) {
      this._end();
    }
  };

  private readonly _onKeyDown = (event: KeyboardEvent): void => {
    if (MODIFIER_KEYS.has(event.key)) {
      return;
    }
    this._focusAtKeyDown = deepActiveElement();
    if (event.key === 'Escape' && this._tip.open) {
      event.preventDefault();
    }
    // Keys also scroll grids in shadow roots, whose `scroll` never reaches the document.
    this._dismiss();
  };

  // A focus move inside one shadow root never reaches the document, so it is read from the key.
  private readonly _onKeyUp = (event: KeyboardEvent): void => {
    const before = this._focusAtKeyDown;
    this._focusAtKeyDown = undefined;
    const focused = deepActiveElement();
    if (before === undefined || !focused || focused === before || isEditable(focused)) {
      return;
    }
    const anchor = this._innermostTitled(event.composedPath());
    if (!anchor) {
      return;
    }
    this._begin(anchor);
    this._byFocus = true;
    // A script that moves focus sends no key.
    focused.addEventListener('blur', this._onFocusLost, {
      once: true,
      signal: this._listeners?.signal,
    });
  };

  private _keepAway(el: Element): void {
    if (!this._stripped.has(el)) {
      const title = el.getAttribute('title') ?? '';
      // Empty, not removed: an empty title hides the ancestors' too, and the app's next write shows.
      el.setAttribute('title', '');
      const named = el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby');
      const described = el.hasAttribute('aria-description') || el.hasAttribute('aria-describedby');
      // As accname does: the title is the name when nothing else gives one, else the description.
      const added =
        !named && !el.textContent?.trim() ? 'aria-label' : described ? null : 'aria-description';
      if (added) {
        el.setAttribute(added, title);
      }
      this._stripped.set(el, { title, added });
      this._observer.observe(el, { attributes: true, attributeFilter: ['title'] });
    }
  }

  private _begin(anchor: Element): void {
    this._end();
    this._keepAway(anchor);
    this._anchor = anchor;
    const warm = performance.now() - this._hiddenAt < SKIP_DELAY_MS;
    this._showTimer = setTimeout(() => this._show(), warm ? 0 : SHOW_DELAY_MS);
  }

  private _stay(): void {
    clearTimeout(this._leaveTimer);
    this._leaveTimer = undefined;
  }

  private _leave(): void {
    if (!this._anchor || this._byFocus) {
      return;
    }
    // Nothing on screen to cross onto, so a pending tooltip ends now.
    if (!this._tip.open) {
      this._end();
    } else if (this._leaveTimer === undefined) {
      this._leaveTimer = setTimeout(this._end, LEAVE_DELAY_MS);
    }
  }

  private _show(): void {
    const anchor = this._anchor;
    const title = anchor ? this._stripped.get(anchor)?.title : null;
    if (anchor?.isConnected && title) {
      this._tip.show(anchor.getBoundingClientRect(), title);
    }
  }

  private _onTitleChange(records: MutationRecord[]): void {
    for (const el of new Set(records.map((record) => record.target as Element))) {
      const stripped = this._stripped.get(el);
      if (!stripped) {
        continue;
      }
      const title = el.getAttribute('title');
      stripped.title = title;
      if (stripped.added && title) {
        el.setAttribute(stripped.added, title);
      } else if (stripped.added) {
        el.removeAttribute(stripped.added);
      }
      el.setAttribute('title', '');
      if (el === this._anchor && this._tip.open) {
        if (title) {
          this._show();
        } else {
          this._hide();
        }
      }
    }
    // Drops the records of the titles emptied again above: they are ours, not the app's.
    this._observer.takeRecords();
  }

  // Only a pointer brings a native tooltip back, so only a pointer tooltip keeps its title away.
  private readonly _dismiss = (): void => {
    if (this._byFocus) {
      this._end();
    } else {
      this._hide();
    }
  };

  private _hide(): void {
    clearTimeout(this._showTimer);
    this._stay();
    if (this._tip.open) {
      this._tip.hide();
      this._hiddenAt = performance.now();
    }
  }

  private readonly _end = (): void => {
    this._hide();
    this._onTitleChange(this._observer.takeRecords());
    this._observer.disconnect();
    this._stripped.forEach(({ title, added }, el) => {
      if (title === null) {
        el.removeAttribute('title');
      } else {
        el.setAttribute('title', title);
      }
      if (added) {
        el.removeAttribute(added);
      }
    });
    this._stripped.clear();
    this._anchor = null;
    this._byFocus = false;
  };
}
