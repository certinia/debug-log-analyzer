/*
 * Copyright (c) 2023 Certinia Inc. All rights reserved.
 */
import '#vscode-elements/vscode-toolbar-button.js';
import { consume } from '@lit/context';
import { LitElement, css, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import { eventBus } from '#core/events/EventBus.js';
import { ResizeController } from '#core/events/ResizeController.js';
import { logStatusContext, type LogStatus } from '#core/log/logStatus.js';
import { formatDuration } from '#core/utility/Util.js';
import type { LogIdentityData } from '../features/app/logIdentity.js';
import {
  ISSUE_SOURCES,
  SEVERITY_META,
  describeIssues,
  worstSeverity,
  type IssueSource,
  type LogIssue,
} from '../features/notifications/types.js';
import type { LogTitle } from './LogTitle.js';
import { computeVisibleCount } from './overflowFit.js';

// styles
import { anchoredPopoverStyles } from '../styles/anchoredPopover.styles.js';
import { globalStyles } from '../styles/global.styles.js';
import { menuRowStyles } from '../styles/menuRow.styles.js';

// web components
import '../features/notifications/components/IssueList.js';
import '../features/notifications/components/NotificationCentre.js';
import './Divider.js';
import './DotSeparator.js';
import './HeaderMenu.js';
import './LogIdentity.js';
import './LogMeta.js';
import './LogProblemsChip.js';
import './LogTitle.js';

/**
 * The identity chunks in keep order (the last sheds first), each tied to its
 * `LogIdentityData` field, its menu label and its label cap.
 */
const IDENTITY_CHUNKS = [
  { chunk: 'entry', field: 'entryPoint', label: 'Entry point', cap: '24ch', skeletonWidth: '12ch' },
  { chunk: 'user', field: 'user', label: 'User', cap: '16ch', skeletonWidth: '8ch' },
  { chunk: 'time', field: 'startTime', label: 'Started', cap: '', skeletonWidth: '8ch' },
] as const satisfies readonly {
  chunk: string;
  field: keyof LogIdentityData;
  label: string;
  cap: string;
  skeletonWidth: string;
}[];

/**
 * What the header sheds as it narrows, in the order it *keeps* them: the transaction
 * identity goes first, one item at a time from the right — time, then user, then entry
 * point (losing "when" before "who" before "what") — then log meta (all passive info),
 * then the bell (tool-level, usually empty), then the Inspector toggle (also on the
 * command palette, and the docked panel is visible either way), and log problems last —
 * the only signal that can invalidate the whole analysis. Everything shed reappears
 * inside `•••`.
 */
const CHUNKS = [
  'problems',
  'inspector',
  'bell',
  'meta',
  ...IDENTITY_CHUNKS.map(({ chunk }) => chunk),
] as const;
type Chunk = (typeof CHUNKS)[number];

/** Every box whose width the fit reads. */
const MEASURED = [...CHUNKS.map((chunk) => `.chunk--${chunk}`), 'header-menu', 'log-title'].join(
  ', ',
);

/**
 * Allowed per chunk on top of its measured width, for the gap its group puts before it.
 * The right-hand group's gap is smaller, so those chunks are over-reserved by 2px —
 * erring toward collapsing a beat early rather than toward clipping.
 */
const CHUNK_GAP = 6;

/**
 * Used until `log-title` has been laid out and its floor can be read. `10ch` in the
 * default font; measured rather than trusted, so the two can't drift.
 */
const TITLE_FLOOR_FALLBACK = 88;

/** One shed value in the `•••` menu: the header's own compact text. */
interface DetailRow {
  label: string;
  value: string;
  /** The full value, when it says more than `value` does. */
  detail?: string;
}

@customElement('nav-bar')
export class NavBar extends LitElement {
  @property()
  logName = '';

  @property()
  logPath = '';

  @consume({ context: logStatusContext, subscribe: true })
  @property({ attribute: false })
  logStatus: LogStatus = 'parsing';

  @property()
  logSize: number | null = null;

  @property()
  logDuration: number | null = null;

  /** Problems found in the log. `null` while it is still parsing. */
  @property({ attribute: false })
  logProblems: readonly LogIssue[] | null = null;

  /** Notifications about the tool — today, parser diagnostics. */
  @property({ attribute: false })
  notifications: readonly LogIssue[] = [];

  /** Transaction identity (entry point · user · start time). `null` while parsing. */
  @property({ attribute: false })
  logIdentity: LogIdentityData | null = null;

  /** The issue list opened from a collapsed row in `•••`, or none. */
  @state()
  private _openIssues: IssueSource | null = null;

  /** How many leading `CHUNKS` stay in the header; the rest are in the `•••` menu. */
  @state()
  private _visible: number = CHUNKS.length;

  /**
   * Natural width per chunk, measured while it is inline. Cached rather than
   * re-measured because a collapsed chunk has no box to measure — and so the cache is
   * dropped whenever content that can change a width arrives, see {@link willUpdate}.
   */
  private _widths = new Map<Chunk, number>();
  private _menuWidth = 0;
  private _hostWidth = 0;
  private _titleFloor = TITLE_FLOOR_FALLBACK;
  private _titleEl: LogTitle | null = null;

  private readonly _resize = new ResizeController(this, (entries) => {
    const host = entries.find((entry) => entry.target === this);
    if (host) {
      // Zero width means we're hidden, not narrow — keep the current layout.
      if (!host.contentRect.width) {
        return;
      }
      this._hostWidth = host.contentRect.width;
    }
    this._fit();
  });

  static styles = [
    globalStyles,
    anchoredPopoverStyles,
    menuRowStyles,
    css`
      :host {
        display: flex;
        flex-direction: column;
        justify-content: center;
        /* VS Code's side-bar/panel title height, so this row reads as a title bar rather
           than as content pressed against the top edge (and the count badges have room). */
        min-height: 35px;
        color: var(--lana-editor-fg);
      }

      .navbar {
        display: flex;
        /* Wide enough to read as a gap: the count badge overhangs its control by 3px. */
        gap: 16px;
        justify-content: space-between;
        font-family: var(--lana-font-ui);
        align-items: center;
        min-width: 0;
      }

      .navbar--left {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        flex: 1 1 auto;
      }

      /* Cancel log-title's inner 6px so its text sits on the shared header left guide
         (the hover background keeps its padding). */
      .navbar--left > log-title {
        margin-left: -6px;
      }

      .navbar--right {
        display: flex;
        align-items: center;
        gap: 4px;
        flex: 0 0 auto;
      }

      /* A collapsible unit, measured as one box. Never shrinks: a squeezed chunk would
         measure narrower than it needs and the ladder would oscillate. */
      .chunk {
        display: flex;
        align-items: center;
        gap: 6px;
        flex: 0 0 auto;
      }

      .menu-collapsed {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      header-menu {
        anchor-name: --nav-bar-more;
      }

      /* The list a collapsed issue row opens, in place of the chip's own panel: same
         look and width, anchored where the chip went. */
      .issues-popover {
        position-anchor: --nav-bar-more;
        position-area: bottom span-left;
        margin: var(--lana-space-xs) 0 0 0;
        box-sizing: border-box;
        width: 400px;
        max-width: 92vw;
        max-height: 540px;
        overflow-y: auto;
        padding: var(--lana-space-xs);
      }

      .issues-popover__head {
        padding: var(--lana-space-3xs) var(--lana-space-sm) var(--lana-space-xs);
        font-weight: 600;
        font-size: var(--lana-text-base);
        color: var(--lana-fg);
      }

      .menu-section__label {
        padding: 4px 8px 2px;
        font-size: var(--lana-text-sm);
        font-weight: 600;
        color: var(--lana-fg-muted);
      }

      .menu-section__empty {
        padding: 2px 8px 4px;
        font-size: var(--lana-text-base);
        color: var(--lana-fg-muted);
      }

      .menu-details {
        display: grid;
        grid-template-columns: auto 1fr;
        gap: var(--lana-space-3xs) var(--lana-space-sm);
        margin: 0;
        padding: var(--filter-popover-row-padding);
        font-size: var(--filter-popover-row-font-size);
      }

      .menu-details dt {
        color: var(--lana-fg-muted);
      }

      .menu-details dd {
        margin: 0;
        font-variant-numeric: tabular-nums;
        overflow-wrap: anywhere;
      }
    `,
  ];

  /**
   * A new log can widen a chunk — a badge gaining a digit, or log meta replacing its
   * skeleton — and a collapsed chunk has no box to re-measure. So content changes reset
   * the ladder to fully inline and discard the cache; the observer then re-measures every
   * chunk from its real box and re-settles.
   */
  override willUpdate(changed: PropertyValues<this>): void {
    if (
      changed.has('logSize') ||
      changed.has('logDuration') ||
      changed.has('logProblems') ||
      changed.has('notifications') ||
      changed.has('logIdentity') ||
      changed.has('logStatus')
    ) {
      this._widths.clear();
      this._visible = CHUNKS.length;
    }
  }

  /** Re-fit in the observer's report after each render: a new log can change a badge's width. */
  override updated(): void {
    this._resize.track(this.renderRoot.querySelectorAll(MEASURED));
  }

  render() {
    const sizeText = this._toSize(this.logSize),
      elapsedText = this._formatDuration(this.logDuration);
    // Derived from CHUNKS rather than restated, so re-ordering the ladder is one edit.
    const show = Object.fromEntries(CHUNKS.map((chunk, i) => [chunk, i < this._visible])) as Record<
      Chunk,
      boolean
    >;
    const collapsed = this._collapsedSections(show, sizeText, elapsedText);

    return html`
      <div class="navbar">
        <div class="navbar--left">
          <log-title
            logName="${this.logName}"
            logPath="${this.logPath}"
            details="${[
              sizeText,
              elapsedText,
              ...IDENTITY_CHUNKS.map(({ field }) => this.logIdentity?.[field]?.detail),
            ]
              .filter(Boolean)
              .join(' • ')}"
          ></log-title>
          ${
            show.meta && this._chunkActive('meta')
              ? html`<div class="chunk chunk--meta">
                  <dot-separator></dot-separator>
                  <log-meta logFileSize="${sizeText}" logDuration="${elapsedText}"></log-meta>
                </div>`
              : ''
          }
          ${IDENTITY_CHUNKS.map(({ chunk, field, cap, skeletonWidth }) =>
            show[chunk] && this._chunkActive(chunk)
              ? html`<div class="chunk chunk--${chunk}">
                  <dot-separator></dot-separator>
                  <log-identity
                    .item=${this.logIdentity?.[field] ?? null}
                    cap=${cap}
                    skeletonWidth=${skeletonWidth}
                  ></log-identity>
                </div>`
              : '',
          )}
          ${
            show.problems
              ? html`<div class="chunk chunk--problems">
                  <divider-line orientation="vertical"></divider-line>
                  <log-problems .issues="${this.logProblems}"></log-problems>
                </div>`
              : ''
          }
        </div>
        <div class="navbar--right">
          ${
            show.inspector
              ? html`<div class="chunk chunk--inspector">
                  <vscode-toolbar-button
                    icon="layout-sidebar-right"
                    label="Toggle Inspector"
                    title="Toggle Inspector"
                    @click=${this._toggleInspector}
                  ></vscode-toolbar-button>
                </div>`
              : ''
          }
          ${
            show.bell
              ? html`<div class="chunk chunk--bell">
                  <divider-line orientation="vertical"></divider-line>
                  <notification-centre .issues=${this.notifications}></notification-centre>
                </div>`
              : ''
          }
          <header-menu .marker=${this._collapsedMarker(show)} .collapsedCount=${collapsed.length}>
            ${
              collapsed.length
                ? html`<div slot="collapsed" class="menu-collapsed">
                    ${collapsed.map((section, i) =>
                      i ? html`<divider-line></divider-line>${section}` : section,
                    )}
                  </div>`
                : ''
            }
          </header-menu>
        </div>
      </div>
      ${this._renderIssuesPopover()}
    `;
  }

  /**
   * Which chunks fit. The stage is a pure function of the host width, so it can't flap:
   * `computeVisibleCount` counts the leading (highest-priority) chunks that fit once the
   * title's floor and the always-present `•••` are set aside. Gaps are already folded
   * into the cached widths.
   */
  private _fit(): void {
    if (!this._hostWidth) {
      return;
    }

    this._measure();
    // An inactive chunk renders nothing: it costs the ladder no width, and its zero
    // width is legitimate rather than "not measured yet".
    const active = CHUNKS.map((chunk) => this._chunkActive(chunk));
    const widths = CHUNKS.map((chunk, i) => (active[i] ? (this._widths.get(chunk) ?? 0) : 0));
    // Nothing measured yet (first paint, or the webview is hidden) — leave the layout be.
    if (widths.some((width, i) => width === 0 && active[i])) {
      return;
    }

    // The cap counts every active chunk, inline or in the menu, so a shed can never hand
    // the title its width back. Written to the element rather than held as state: it moves
    // with every resize pixel, and a re-render per pixel would rebuild the whole header.
    const total = widths.reduce((sum, width) => sum + width, 0);
    const cap = Math.max(0, this._hostWidth - this._menuWidth - total);
    this._titleEl?.style.setProperty('--title-max', `${cap}px`);

    const avail = this._hostWidth - this._titleFloor - this._menuWidth;
    // Every render asks the observer for a report, and each report fits, so this must settle:
    // an unchanged stage is not a change, so lit schedules nothing and the loop stops.
    this._visible = computeVisibleCount(widths, avail, 0, 0);
  }

  /**
   * Whether a chunk currently has anything to show. Meta and the identity chunks are the
   * optional ones: each stays active while the log is on its way (skeleton) and goes
   * inactive when the log carries no value for it — a crop with no USER_INFO, or a load
   * that failed and will fill none of them. Inactive rather than empty, because the chunk
   * renders its own leading separator.
   */
  private _chunkActive(chunk: Chunk): boolean {
    if (this.logStatus === 'parsing') {
      return true;
    }
    if (chunk === 'meta') {
      // The formatted values, not the raw ones: a zero size still reads as `0 MB`,
      // which is what log-meta is handed and shows.
      return Boolean(this._toSize(this.logSize) || this._formatDuration(this.logDuration));
    }
    const field = IDENTITY_CHUNKS.find((identity) => identity.chunk === chunk)?.field;
    return !field || Boolean(this.logIdentity?.[field]);
  }

  private _measure(): void {
    const root = this.shadowRoot;
    if (!root) {
      return;
    }

    for (const chunk of CHUNKS) {
      const width = root.querySelector<HTMLElement>(`.chunk--${chunk}`)?.offsetWidth ?? 0;
      if (width > 0) {
        this._widths.set(chunk, width + CHUNK_GAP);
      }
    }

    const menuWidth = root.querySelector<HTMLElement>('header-menu')?.offsetWidth ?? 0;
    if (menuWidth > 0) {
      this._menuWidth = menuWidth + CHUNK_GAP;
    }

    this._titleEl ??= root.querySelector<LogTitle>('log-title');
    // Re-read every pass: the floor is a `ch` value, so it settles as the font loads.
    const floor = this._titleEl?.floorWidth ?? 0;
    if (floor > 0) {
      this._titleFloor = floor;
    }
  }

  /**
   * Collapsed controls go into the menu as content, not as their own popover triggers:
   * a trigger inside an open popover means nesting native popovers and clicking twice.
   */
  private _collapsedSections(
    show: Record<Chunk, boolean>,
    sizeText: string,
    elapsedText: string,
  ): TemplateResult[] {
    const sections: TemplateResult[] = [];

    const details = this._detailRows(show, sizeText, elapsedText);
    if (details.length) {
      sections.push(
        html`<div class="menu-section">
          <div class="menu-section__label">Log details</div>
          <dl class="menu-details">
            ${details.map(
              ({ label, value, detail }) =>
                html`<dt>${label}</dt> <dd title=${detail ?? nothing}>${value}</dd>`,
            )}
          </dl>
        </div>`,
      );
    }
    if (!show.bell) {
      sections.push(this._issueSection('notifications'));
    }
    if (!show.inspector) {
      sections.push(
        html`<button class="filter-popover-row menu-row" @click=${this._toggleInspector}>
          <vscode-icon name="layout-sidebar-right" size="16"></vscode-icon>
          <span>Toggle Inspector</span>
        </button>`,
      );
    }
    if (!show.problems && this.logProblems) {
      sections.push(this._issueSection('problems'));
    }

    return sections;
  }

  /**
   * The passive values the header has shed, in reading order. Same compact text as the
   * header, so a shed changes where a value sits and not how it reads.
   */
  private _detailRows(
    show: Record<Chunk, boolean>,
    sizeText: string,
    elapsedText: string,
  ): DetailRow[] {
    const rows: DetailRow[] = [];

    if (!show.meta) {
      if (sizeText) {
        rows.push({ label: 'Size', value: sizeText });
      }
      if (elapsedText) {
        rows.push({ label: 'Duration', value: elapsedText });
      }
    }
    for (const { chunk, field, label } of IDENTITY_CHUNKS) {
      const item = this.logIdentity?.[field];
      if (!show[chunk] && item) {
        // No tooltip when it only repeats the row: a hover has to add something.
        const detail = item.detail === item.label ? undefined : item.detail;
        const value = item.count ? `${item.label} +${item.count}` : item.label;
        rows.push({ label, value, detail });
      }
    }

    return rows;
  }

  /**
   * One row with the count, not the list: a menu holds commands, and a long list in it
   * would scroll inside a scroll. The row opens the list as its own panel, as the chip does.
   */
  private _issueSection(source: IssueSource): TemplateResult {
    const { label, icon, noun } = ISSUE_SOURCES[source];
    const issues = this._issuesOf(source);
    const worst = worstSeverity(issues);
    return html`<button
      class="filter-popover-row menu-row"
      title=${describeIssues(issues, noun, label)}
      @click=${() => void this._showIssues(source)}
    >
      <vscode-icon name=${worst ? SEVERITY_META[worst].icon : icon} size="16"></vscode-icon>
      <span>${issues.length ? `${label} (${issues.length})` : label}</span>
    </button>`;
  }

  private _issuesOf(source: IssueSource): readonly LogIssue[] {
    return source === 'problems' ? (this.logProblems ?? []) : this.notifications;
  }

  /** Opens after `•••` closes on the row's click, so the two panels never stack. */
  private async _showIssues(source: IssueSource): Promise<void> {
    this._openIssues = source;
    await this.updateComplete;
    const panel = this.renderRoot.querySelector<HTMLElement>('.issues-popover');
    // Optional calls: jsdom implements no popover API.
    panel?.showPopover?.();
    panel?.focus();
  }

  /**
   * The `•••` row that opened the panel is hidden by now, so focus that would fall to the
   * page goes back to `•••`. A click elsewhere keeps the focus it gave.
   */
  private _onIssuesToggle(event: ToggleEvent): void {
    const lost = !document.activeElement || document.activeElement === document.body;
    if (event.newState === 'closed' && lost) {
      this.renderRoot.querySelector<HTMLElement>('header-menu')?.focus();
    }
  }

  private _renderIssuesPopover(): TemplateResult {
    const source = this._openIssues;
    const issues = source ? this._issuesOf(source) : [];
    const { label, empty } = source ? ISSUE_SOURCES[source] : { label: '', empty: '' };
    return html`<div
      class="issues-popover filter-popover popover-anchored"
      popover
      role="group"
      tabindex="-1"
      aria-label=${label}
      @toggle=${this._onIssuesToggle}
    >
      ${
        source
          ? html`<div class="issues-popover__head">${label}</div> ${
                issues.length
                  ? html`<issue-list .issues=${issues}></issue-list>`
                  : html`<div class="menu-section__empty">${empty}</div>`
              }`
          : nothing
      }
    </div>`;
  }

  /**
   * The dot on `•••` stands in for whichever counts have left the header. Presence only,
   * not severity: header chrome carries no severity colour.
   */
  private _collapsedMarker(show: Record<Chunk, boolean>): boolean {
    return (
      (!show.bell && this.notifications.length > 0) ||
      (!show.problems && (this.logProblems?.length ?? 0) > 0)
    );
  }

  private _toggleInspector(): void {
    eventBus.emit('detail:toggle', {});
  }

  _formatDuration(duration: number | null) {
    if (!duration && duration !== 0) {
      return '';
    }

    return formatDuration(duration);
  }

  _toSize(fileSize: number | null) {
    if (!fileSize && fileSize !== 0) {
      return '';
    }

    return parseFloat((fileSize / 1_000_000).toFixed(2)) + ' MB';
  }
}
