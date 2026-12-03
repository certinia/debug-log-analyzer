/*
 * Copyright (c) 2026 Certinia Inc. All rights reserved.
 */
import {
  html,
  LitElement,
  nothing,
  type CSSResultGroup,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { createRef, ref } from 'lit/directives/ref.js';
import { styleMap } from 'lit/directives/style-map.js';

import {
  expansionOf,
  GridStore,
  Group,
  navigate,
  sameTarget,
  type Calcs,
  type ExpandPolicy,
  type GridExpansion,
  type ExportOptions,
  type FindDirection,
  type FindQuery,
  type GroupBy,
  type RowFilter,
  type RowKey,
  type RowTarget,
  type RowView,
  type Scheduler,
  type SortDirection,
  type TreeSource,
} from '../core/index.js';
import { GridView, rowId, type FindMarks } from '../render/index.js';
import type { GridColumn } from './column.js';
import { gridKey } from './keyboard.js';
import { litPainter, total } from './painter.js';
import { sightOf } from './sight.js';
import { columnTracks, headerWidth, minWidthOf, naturalWidth } from './sizing.js';
import { StoreController } from './store-controller.js';
import { gridStyles } from './styles.js';
import { browserScheduler } from './yield.js';

const RESIZE_STEP = 16;

const headId = (index: number): string => `head-${index}`;

export interface GridSelectDetail<R> {
  /** The selected data row; null for a group row or no selection. */
  row: R | null;
  target: RowTarget<R> | null;
  /** True when a click or a key made it; false for {@link LvGrid.goTo} and {@link LvGrid.deselect}. */
  user: boolean;
}

export interface GridRowDetail<R> {
  /** The data row; null for a group row or, on `lv-grid-locate`, for none. */
  row: R | null;
}

export interface GridContextDetail<R> extends GridRowDetail<R> {
  event: MouseEvent;
}

export interface GridFindDetail {
  total: number;
  /** The current match, from 0; -1 for none. */
  current: number;
}

export interface GridSort {
  column: string;
  dir: SortDirection;
}

/** The rows or shown columns changed, so find's match numbers no longer hold. */
export interface GridReshapeDetail {
  reason: 'sort' | 'columns' | 'filter' | 'group' | 'source';
}

/** Before the first rows, or when no row has children. */
const NO_EXPANSION: GridExpansion = Object.freeze({
  canExpand: false,
  canCollapse: false,
});

/**
 * An error from work the grid started itself, which no caller can catch. Cancel the event
 * once the error is shown or logged; an error left uncancelled is thrown uncaught.
 */
export interface GridErrorDetail {
  error: unknown;
  action: 'build' | 'toggle' | 'copy';
}

export interface GridColumnDetail {
  column: string;
}

export interface GridHeaderContextDetail extends GridColumnDetail {
  event: MouseEvent;
}

export interface GridColumnResizeDetail extends GridColumnDetail {
  width: number;
}

declare global {
  interface HTMLElementTagNameMap {
    'lv-grid': LvGrid;
  }
}

const NOTHING_MARKED: ReadonlySet<RowKey> = new Set();
const NOTHING_TO_MEASURE: ReadonlySet<string> = new Set();

/** Whether a list property holds other items, so the same items in a new array do nothing. */
const itemsChanged = (next: readonly unknown[], prev: readonly unknown[] | undefined): boolean =>
  !prev || next.length !== prev.length || next.some((item, i) => item !== prev[i]);

const shown = <R>(columns: readonly GridColumn<R>[]): GridColumn<R>[] =>
  columns.filter((column) => !column.hidden);

const shownIds = <R>(columns: readonly GridColumn<R>[] | undefined): string[] =>
  shown(columns ?? []).map((column) => column.id);

/**
 * A virtualised tree grid. Set `columns` and `source`; it sorts from its header, and the
 * keyboard moves, opens and closes rows. Events bubble but stay inside the host's shadow
 * root: `lv-grid-select`, `lv-grid-locate` (hover), `lv-grid-context`,
 * `lv-grid-header-context`, `lv-grid-column-resize`, `lv-grid-find-results`,
 * `lv-grid-reshape`, `lv-grid-expand` (a data row the user opened), `lv-grid-expansion-change`
 * (whether a row can still open or close changed) and `lv-grid-error`.
 * When a build throws, the grid shows an alert in place of its rows until a build succeeds.
 */

/** How a {@link LvGrid.goTo} ended. */
export type GoToResult = 'selected' | 'none-shown' | 'superseded';

@customElement('lv-grid')
export class LvGrid<R extends object = object> extends LitElement {
  static styles: CSSResultGroup = gridStyles;

  @property({ attribute: false })
  source: TreeSource<R> | null = null;

  @property({ attribute: false, hasChanged: itemsChanged })
  columns: readonly GridColumn<R>[] = [];

  @property({ attribute: false, hasChanged: itemsChanged })
  filters: readonly RowFilter<R>[] = [];

  @property({ attribute: false })
  groupBy: GroupBy<R> | null = null;

  /** Which rows start expanded. Read when the first `source` is set. */
  @property({ attribute: false })
  expanded: ExpandPolicy<R> = false;

  /** Rows to mark, like the row another view points at. */
  @property({ attribute: false })
  marked: ReadonlySet<RowKey> = NOTHING_MARKED;

  /** Extra classes for a data row, such as one a host style colours by. */
  @property({ attribute: false })
  rowClass: ((row: R) => string | undefined) | null = null;

  /** The treegrid's accessible name. */
  @property()
  label: string | null = null;

  /** A row's height before it is measured. */
  @property({ type: Number, attribute: 'row-height' })
  rowHeight = 24;

  /** A data row's lines of text, so a tall row has its height before it is drawn. Read when the grid first shows. */
  @property({ attribute: false })
  rowLines: ((row: R) => number) | null = null;

  /** Copy writes each row's tree under it; off, top-level rows only. */
  @property({ type: Boolean, attribute: 'copy-tree' })
  copyTree = true;

  /** How long steps share the thread. Read when the first `source` is set. */
  @property({ attribute: false })
  scheduler: Scheduler = browserScheduler;

  /** The sorted column. The header sets it too. */
  @property({ attribute: false })
  sort: GridSort | null = null;

  /** Keeps the first shown column in view on a horizontal scroll. */
  @property({ type: Boolean, attribute: 'freeze-first', reflect: true })
  freezeFirst = false;

  /** Where the footer sits when the rows do not fill the grid: its bottom edge, or under the last row. */
  @property({ attribute: 'footer-position', reflect: true })
  footerPosition: 'bottom' | 'rows' = 'bottom';

  /** Takes the height of its rows, up to `--grid-max-height`; past it the rows scroll inside. */
  @property({ type: Boolean, attribute: 'fit-rows', reflect: true })
  fitRows = false;

  /** What the body shows when the source has no rows and no build runs, such as "No SOQL queries found". */
  @property({ attribute: false })
  placeholder: string | null = null;

  /** What the body shows in place of `placeholder` when the source has rows but the filters hide them all. */
  @property({ attribute: false })
  filteredPlaceholder: string | null = 'No results match your filters';

  /** The alert shown in place of the rows while a build fails. */
  @property({ attribute: false })
  errorText = 'The table could not be updated.';

  /** Whether a shown row can be opened, and whether one can be closed. */
  get expansion(): GridExpansion {
    return this.lastExpansion;
  }

  private lastExpansion = NO_EXPANSION;

  private store: GridStore<R> | null = null;
  private readonly data = new StoreController<R>(this);
  private view: GridView<R> | null = null;
  private shown: RowView<R> | null = null;
  private calcs: Calcs<R> = {};
  private shownColumns: { from: readonly GridColumn<R>[]; shown: GridColumn<R>[] } | null = null;
  private sortedBy: { sort: unknown; calc: unknown; dir: SortDirection } | null = null;
  private selected: RowTarget<R> | null = null;
  /** Counts selections and goTo calls, so a goTo can tell one was made while it waited. */
  private selections = 0;
  /** Where the selection was last seen, to skip a search of every row. */
  private selectedAt = -1;
  /** The rows the selection was last not found in: rows do not change, so neither does that. */
  private missedIn: RowView<R> | null = null;
  private hovered = -1;
  private failure: { readonly error: unknown } | undefined;
  /** The header the keyboard is on, by shown-column index; -1 while it is on the rows. */
  @state()
  private activeHead = -1;
  /** Enter clicks a row's link; that click must not reach the row as a select. */
  private followingLink = false;
  private found: FindMarks<R> | null = null;
  // Goes up with each find and clear, so a find still running sees it is stale.
  private searches = 0;
  /** Widths the user set, by column id. They win over a column's own `width`. */
  private readonly widths = new Map<string, number>();
  /** `content` widths measured for this `source`, by column id. */
  private readonly measured = new Map<string, number>();
  /** Columns to autosize at the next measure; each keeps its width until then. */
  private readonly pending = new Set<string>();
  /** The rows shown when `source` last changed: the old source's, not yet replaced. */
  private rowsBeforeSource: RowView<R> | undefined;
  /** What those rows paint with until the new source's rows replace them: new columns may not read old rows. */
  private paintBeforeSource:
    { columns: GridColumn<R>[]; rowClass: ((row: R) => string | undefined) | null } | undefined;
  /** The columns this render gives a `max-content` track, so the next draw measures them. */
  private measuring: ReadonlySet<string> = NOTHING_TO_MEASURE;
  private readonly scrollerRef = createRef<HTMLDivElement>();
  private readonly bodyRef = createRef<HTMLDivElement>();

  constructor() {
    super();
    this.addController({
      hostConnected: () => this.view?.connect(),
      hostDisconnected: () => this.view?.disconnect(),
    });
  }

  /** Resolves once every step started so far has run and its rows are shown. */
  async settled(): Promise<void> {
    await this.store?.settled();
    await this.updateComplete;
  }

  /** Opens every row and every group. */
  async expandAll(): Promise<void> {
    await this.store?.expandAll();
  }

  /** Closes every row and every group. */
  async collapseAll(): Promise<void> {
    await this.store?.collapseAll();
  }

  /** Opens the shallowest level that has a closed row. A group is the top level. */
  async expandLevel(): Promise<void> {
    await this.store?.expandLevel();
  }

  /** Closes the deepest level that has an open row. A group is the top level. */
  async collapseLevel(): Promise<void> {
    await this.store?.collapseLevel();
  }

  /**
   * Runs the filters and column calcs again, for a filter or calc that reads state that
   * changed, such as a time window.
   */
  async refresh(): Promise<void> {
    // Only a filter or a group order by a total can move rows; with neither, matches hold.
    if (this.filters.length || this.groupBy) {
      this.emit<GridReshapeDetail>('lv-grid-reshape', { reason: 'filter' });
    }
    await this.store?.refresh();
  }

  /** The selected data row's key; null for a group row or no selection. */
  get selectedKey(): RowKey | null {
    const target = this.selected;
    return target === null || target instanceof Group ? null : target;
  }

  /**
   * Opens each ancestor on `path` (keys from the root down), then scrolls the deepest shown
   * row on it to the middle and selects it: `'selected'`. `'none-shown'` when no row on the
   * path is shown. `'superseded'` when a selection made while the path opens, by a newer
   * `goTo`, {@link deselect}, a click or a key, wins. Finds rows of a `source` set earlier in
   * the same turn. With `scrollIfVisible` false, a row already in view whole stays where it is.
   */
  async goTo(
    path: readonly RowKey[],
    { scrollIfVisible = true }: { scrollIfVisible?: boolean } = {},
  ): Promise<GoToResult> {
    const selection = ++this.selections;
    // A source set in the same turn reaches the store only in this element's update.
    await this.updateComplete;
    const index = (await this.store?.reveal(path)) ?? -1;
    await this.updateComplete;
    if (selection !== this.selections) {
      return 'superseded';
    }
    if (index < 0) {
      return 'none-shown';
    }
    this.bringIntoView(index, scrollIfVisible);
    this.select(this.targetAt(index), index);
    return 'selected';
  }

  /** Moves keyboard focus to the grid, so its keys and copy work. */
  override focus(options?: FocusOptions): void {
    this.scrollerRef.value?.focus(options);
  }

  /** The header row's height in px, read from layout on each call; 0 before the first render. */
  get headerHeight(): number {
    return this.renderRoot.querySelector<HTMLElement>('.head')?.offsetHeight ?? 0;
  }

  /**
   * Clears the selection and reports it in `lv-grid-select`. Does nothing when no row is
   * selected. True when it cleared one.
   */
  deselect(): boolean {
    if (this.selected === null) {
      return false;
    }
    this.select(null);
    return true;
  }

  /**
   * Searches the text of every shown column with a `text`, over every row that passes the
   * filters, open or not. Marks the matches and reports the total in `lv-grid-find-results`.
   * Searching the same query again, as after a sort or a filter, keeps the current match on
   * its row: the same match in that row, else the row's first, marked without opening or
   * scrolling to it. `current` is -1 when that row has no match now, or none was current.
   * Null when a newer find, a clear or a rebuild replaced the search.
   */
  async find(query: FindQuery): Promise<GridFindDetail | null> {
    const cells = this.visibleColumns().flatMap((column) => (column.text ? [column.text] : []));
    const search = ++this.searches;
    const last = this.found;
    const row = last && last.current >= 0 ? last.result.rowOf(last.current) : undefined;
    const offset = last && row ? last.current - last.result.firstMatchIn(row) : 0;
    const result = await this.store?.find(query, cells);
    if (!result || search !== this.searches) {
      return null;
    }
    const same =
      last?.result.pattern?.source === result.pattern?.source &&
      last?.result.pattern?.flags === result.pattern?.flags;
    const first = row && same ? result.firstMatchIn(row) : -1;
    const kept = first + offset;
    const keptRow = result.rowOf(kept);
    const inRow = keptRow !== undefined && result.firstMatchIn(keptRow) === first;
    const current = first >= 0 && inRow ? kept : first;
    this.found = result.pattern ? { result, current } : null;
    this.view?.setFind(this.found);
    const detail = { total: result.total, current };
    this.emit<GridFindDetail>('lv-grid-find-results', detail);
    return detail;
  }

  /**
   * The match nearest the rows in sight: for `next` the first at or after the top one, for
   * `prev` the last at or before the bottom one. -1 when none lies that way.
   */
  nearView(direction: FindDirection): number {
    const scroller = this.scrollerRef.value;
    const result = this.found?.result;
    if (!scroller || !result?.total || !this.shown) {
      return -1;
    }
    const last = result.total - 1;
    const painted =
      this.bodyRef.value?.querySelectorAll<HTMLElement>(':scope > [data-index]:not([hidden])') ??
      [];
    const sight = sightOf(scroller, painted);
    switch (sight) {
      case 'above':
        return direction === 'next' ? -1 : last;
      case 'below':
        return direction === 'next' ? 0 : -1;
      case 'folded':
        return direction === 'next' ? 0 : last;
    }
    if (direction === 'next') {
      const match = result.firstMatchFrom(this.shown, sight.first);
      return match > last ? -1 : match;
    }
    return result.firstMatchFrom(this.shown, sight.last + 1) - 1;
  }

  /**
   * Opens the way to match `match` (numbered from 0) and marks it current. A row out of
   * view whole scrolls to the middle; one in view stays where it is. -1 marks no match
   * current, as when the current match is in another grid.
   */
  async setCurrentMatch(match: number): Promise<void> {
    const found = this.found;
    if (!found || match < -1 || match >= found.result.total) {
      return;
    }
    found.current = match;
    if (match < 0) {
      // A scroll held while hidden would bring back a match no longer current.
      this.view?.cancelScroll();
      this.view?.setFind(found);
      return;
    }
    const row = found.result.rowOf(match);
    // A group row is always on screen: there is no path to open.
    const index =
      row instanceof Group
        ? (this.shown?.indexOf(row) ?? -1)
        : ((await this.store?.reveal(found.result.pathOf(match))) ?? -1);
    await this.updateComplete;
    // A close, a newer search or a newer step while the row opened replaced this match.
    if (this.found !== found || found.current !== match) {
      return;
    }
    if (index >= 0) {
      this.bringIntoView(index, false);
    }
    this.view?.setFind(found);
  }

  clearFind(): void {
    this.searches++;
    this.found = null;
    this.view?.setFind(null);
  }

  /** The shown columns' text for every row that passes the filters, open or not. */
  async exportText(options: ExportOptions): Promise<string | null> {
    const columns = this.visibleColumns().flatMap((column) => {
      const value = column.exportText ?? column.text;
      return value ? [{ title: column.title, value }] : [];
    });
    return (await this.store?.exportText(columns, options)) ?? null;
  }

  /**
   * Sets a column's width in pixels, no less than its `minWidth`, over its own `width`.
   * Only the column tracks change: no row paints again.
   */
  setColumnWidth(id: string, width: number): void {
    const column = this.columns.find((c) => c.id === id);
    if (column) {
      this.widths.set(id, Math.max(Math.round(width), minWidthOf(column)));
      this.pending.delete(id);
      this.requestUpdate();
    }
  }

  /**
   * Fits a shown column to the widest of its header, its footer and its painted cells, as a
   * double-click on its header edge does, then reports the width in `lv-grid-column-resize`.
   */
  autosizeColumn(id: string): void {
    this.autosize(this.visibleColumns().filter((column) => column.id === id));
  }

  /** {@link autosizeColumn} for each shown column; a `flex` one drops its user width and takes the free room again. */
  autosizeColumns(): void {
    const columns = this.visibleColumns();
    const flex = (column: GridColumn<R>): boolean => (column.width ?? 'flex') === 'flex';
    for (const column of columns.filter(flex)) {
      this.widths.delete(column.id);
    }
    this.autosize(columns.filter((column) => !flex(column)));
  }

  /** Drops every width the user set, so each column goes back to its own `width`. */
  resetColumnWidths(): void {
    this.widths.clear();
    this.pending.clear();
    this.requestUpdate();
  }

  /** Copies what `exportText` gives, tab-separated, as Ctrl/Cmd+C on the grid does. */
  async copy(): Promise<void> {
    const text = await this.exportText({ format: 'tsv', tree: this.copyTree });
    if (text !== null) {
      await navigator.clipboard.writeText(text);
    }
  }

  protected willUpdate(changed: PropertyValues): void {
    if (changed.has('source')) {
      this.measured.clear();
      this.rowsBeforeSource = this.data.snapshot?.rows;
      if (this.shown) {
        this.paintBeforeSource ??= {
          columns: changed.has('columns') ? shown(changed.get('columns')) : this.visibleColumns(),
          rowClass: changed.has('rowClass') ? changed.get('rowClass') : this.rowClass,
        };
      }
    }
    this.measuring = this.toMeasure();
    const store = this.store;
    if (!store) {
      if (this.source) {
        this.createStore(this.source);
      }
      return;
    }
    if (changed.has('source') && this.source) {
      this.background(store.setSource(this.source), 'build');
    }
    if (changed.has('filters')) {
      this.background(store.setFilters(this.filters), 'build');
      this.emit<GridReshapeDetail>('lv-grid-reshape', { reason: 'filter' });
    }
    if (changed.has('groupBy')) {
      this.background(store.setGroupBy(this.groupBy), 'build');
      this.emit<GridReshapeDetail>('lv-grid-reshape', { reason: 'group' });
    }
    if ((changed.has('columns') || changed.has('sort')) && this.calcsChanged()) {
      this.background(store.setCalcs(this.calcs), 'build');
    }
    if (changed.has('sort') || changed.has('columns')) {
      this.background(this.applySort(), 'build');
    }
    if (
      changed.has('columns') &&
      itemsChanged(shownIds(this.columns), shownIds(changed.get('columns')))
    ) {
      this.emit<GridReshapeDetail>('lv-grid-reshape', { reason: 'columns' });
      this.activeHead = Math.min(this.activeHead, shownIds(this.columns).length - 1);
    }
  }

  protected firstUpdated(): void {
    this.makeView();
  }

  protected updated(changed: PropertyValues): void {
    // After the render, so a new grid has its height when a listener asks which grids show.
    if (changed.has('source') && this.source) {
      this.emit<GridReshapeDetail>('lv-grid-reshape', { reason: 'source' });
    }
    const snapshot = this.data.snapshot;
    this.toggleAttribute('busy', snapshot?.busy ?? false);
    if (snapshot?.failed !== this.failure) {
      this.failure = snapshot?.failed;
      if (this.failure) {
        this.report(this.failure.error, 'build');
      }
      this.syncActive();
    }
    if (this.view && snapshot && snapshot.rows !== this.shown) {
      this.paintBeforeSource = undefined;
      this.shown = snapshot.rows;
      this.view.setRows(snapshot.rows, snapshot.toggled);
      this.syncActive();
      this.syncExpansion(snapshot.rows);
    } else if (changed.has('columns') || changed.has('marked') || changed.has('rowClass')) {
      this.view?.repaint();
    }
    if (changed.has('columns')) {
      this.syncActive();
    }
    this.fitColumns();
  }

  protected render(): TemplateResult {
    const columns = this.visibleColumns();
    const totals = this.data.snapshot?.totals ?? {};
    const footer = columns.some((column) => column.calc || column.footer !== undefined);
    const size = this.data.snapshot?.rows.size ?? 0;
    const failed = this.data.snapshot?.failed !== undefined;
    const notice = this.notice();
    const foot = footer && !failed;
    const rowCount = 1 + (failed ? 0 : size) + (notice ? 1 : 0) + (foot ? 1 : 0);
    return html`<div
      class="scroller"
      role="treegrid"
      aria-label=${this.label ?? nothing}
      tabindex="0"
      aria-rowcount=${rowCount}
      aria-busy=${this.data.snapshot?.busy ?? false}
      style=${styleMap(this.tracks(columns))}
      ${ref(this.scrollerRef)}
      @keydown=${this.onKey}
      @contextmenu=${this.onKeyMenu}
    >
      <div class="busy"></div>
      <div class="row head" role="row" aria-rowindex="1">
        ${columns.map((column, i) => this.headerCell(column, i))}
      </div>
      ${
        notice
          ? html`<div class="placeholder" role="row" aria-rowindex="2">
              <div role="gridcell" aria-colspan=${columns.length}>
                <span role=${notice.role}>${notice.text}</span>
              </div>
            </div>`
          : nothing
      }
      <div
        class="body"
        ?hidden=${failed}
        ${ref(this.bodyRef)}
        @mousedown=${this.onMouseDown}
        @click=${this.onClick}
        @contextmenu=${this.onContextMenu}
        @pointerover=${this.onHover}
        @pointerleave=${this.onLeave}
      ></div>
      ${
        foot
          ? html`<div class="row foot" role="row" aria-rowindex=${rowCount}>
              ${columns.map(
                (column) =>
                  html`<div class="cell ${column.align === 'end' ? 'end' : ''}" role="gridcell">
                    ${column.calc ? total(column, totals[column.id]) : (column.footer ?? nothing)}
                  </div>`,
              )}
            </div>`
          : nothing
      }
    </div>`;
  }

  /** The alert while a build fails, else the placeholder while no row shows. */
  private notice(): { role: 'alert' | 'status'; text: string } | null {
    const snapshot = this.data.snapshot;
    if (snapshot?.failed) {
      return { role: 'alert', text: this.errorText };
    }
    if (snapshot?.rows.size || snapshot?.busy) {
      return null;
    }
    const text = this.source?.roots.length ? this.filteredPlaceholder : this.placeholder;
    return text === null ? null : { role: 'status', text };
  }

  private headerCell(column: GridColumn<R>, index: number): TemplateResult {
    const dir = this.sort?.column === column.id ? this.sort.dir : null;
    const ariaSort = !column.sort
      ? nothing
      : dir === 'asc'
        ? 'ascending'
        : dir === 'desc'
          ? 'descending'
          : 'none';
    return html`<div
      class="cell colhead ${column.align === 'end' ? 'end' : ''} ${index === this.activeHead ? 'active' : ''}"
      id=${headId(index)}
      role="columnheader"
      title=${column.description ?? column.title}
      aria-sort=${ariaSort}
      aria-keyshortcuts=${column.resizable === false ? nothing : 'Shift+ArrowLeft Shift+ArrowRight'}
      ?data-sortable=${column.sort !== undefined}
      @click=${(e: MouseEvent) => this.onHeaderClick(e, column)}
      @contextmenu=${(e: MouseEvent) => this.headerMenu(column.id, e)}
    >
      <span class="title"
        >${column.title}${
          column.sort ? html`<span class="sorter" aria-hidden="true"></span>` : nothing
        }</span
      >
      ${
        column.resizable === false
          ? nothing
          : html`<span
              class="resize"
              @pointerdown=${(e: PointerEvent) => this.startResize(e, column)}
              @dblclick=${() => this.autosize([column])}
            ></span>`
      }
    </div>`;
  }

  private onHeaderClick(e: MouseEvent, column: GridColumn<R>): void {
    if (!(e.target as Element).closest('.resize')) {
      this.cycleSort(column);
    }
  }

  /** Drags the header edge; pointer capture keeps the drag on the handle off its column. */
  private startResize(e: PointerEvent, column: GridColumn<R>): void {
    const handle = e.currentTarget as HTMLElement;
    const head = handle.parentElement;
    if (e.button !== 0 || !head) {
      return;
    }
    e.preventDefault();
    const from = head.getBoundingClientRect().width;
    const x = e.clientX;
    handle.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent): void => this.setColumnWidth(column.id, from + m.clientX - x);
    const end = (): void => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      this.resized(column);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  /** Fits each column again at the next measure. A width the user set holds until then. */
  private autosize(columns: readonly GridColumn<R>[]): void {
    for (const column of columns) {
      if (column.resizable !== false) {
        this.pending.add(column.id);
      }
    }
    this.requestUpdate();
  }

  /**
   * The shown columns to measure next: each `content` column not yet measured for
   * this `source`, and each being autosized. Only once the build is done, so a column keeps
   * a pixel track while rows build, and the header and footer stay lined up with them.
   */
  private toMeasure(): ReadonlySet<string> {
    const snapshot = this.data.snapshot;
    const ids =
      snapshot && !snapshot.busy && snapshot.rows !== this.rowsBeforeSource
        ? this.visibleColumns()
            .filter(
              (column) =>
                this.pending.has(column.id) ||
                (column.width === 'content' &&
                  !this.widths.has(column.id) &&
                  !this.measured.has(column.id)),
            )
            .map((column) => column.id)
        : [];
    return ids.length ? new Set(ids) : NOTHING_TO_MEASURE;
  }

  /**
   * Measures the columns the last render gave a `max-content` track, so a cell is as wide as
   * its content: the header, the footer and the painted rows. With none, it reads no layout,
   * so a scroll frame costs nothing; columns measure once per `source`, so they do not move.
   */
  private fitColumns(): void {
    if (!this.measuring.size) {
      return;
    }
    const snapshot = this.data.snapshot;
    const scroller = this.scrollerRef.value;
    // A hidden grid has painted nothing; it measures once it shows and draws.
    if (!scroller || !this.view?.isVisible || snapshot?.rows !== this.shown) {
      return;
    }
    const rows = [...(this.bodyRef.value?.children ?? [])].filter(
      (row): row is HTMLElement => row instanceof HTMLElement && !row.hidden,
    );
    const foot = scroller.querySelector<HTMLElement>(':scope > .foot');
    this.visibleColumns().forEach((column, at) => {
      if (!this.measuring.has(column.id)) {
        return;
      }
      const head = this.headCell(at);
      const cells = [foot, ...rows].flatMap((row) => {
        const cell = row?.children[at];
        return cell instanceof HTMLElement ? [naturalWidth(cell)] : [];
      });
      const width = Math.max(
        Math.round(Math.max(head ? headerWidth(head) : 0, ...cells)),
        minWidthOf(column),
      );
      if (column.width === 'content') {
        this.measured.set(column.id, Math.min(width, column.maxWidth ?? width));
      }
      if (this.pending.delete(column.id)) {
        this.widths.set(column.id, width);
        this.resized(column);
      }
    });
    this.measuring = NOTHING_TO_MEASURE;
    // As the next render's `styleMap` writes it: a render for this alone would run inside an update.
    for (const [name, value] of Object.entries(this.tracks())) {
      scroller.style.setProperty(name, value);
    }
  }

  private tracks(columns = this.visibleColumns()): Record<string, string> {
    return columnTracks(columns, this.widths, this.measured, this.measuring);
  }

  private resized(column: GridColumn<R>): void {
    const width = this.widths.get(column.id);
    if (width !== undefined) {
      this.emit<GridColumnResizeDetail>('lv-grid-column-resize', { column: column.id, width });
    }
  }

  /** Off, then the column's first direction, then the other, then off again. */
  private cycleSort(column: GridColumn<R>): void {
    if (!column.sort) {
      return;
    }
    const first = column.sortFirst ?? 'asc';
    const dir = this.sort?.column === column.id ? this.sort.dir : null;
    this.sort =
      dir === null
        ? { column: column.id, dir: first }
        : dir === first
          ? { column: column.id, dir: first === 'asc' ? 'desc' : 'asc' }
          : null;
    this.emit<GridReshapeDetail>('lv-grid-reshape', { reason: 'sort' });
  }

  /** Re-sorts only when the sort's inputs change: a re-sort of a large tree is not free. */
  private applySort(): Promise<void> | undefined {
    const sort = this.sort;
    const column = sort && this.columns.find((c) => c.id === sort.column);
    const by =
      sort && column?.sort ? { sort: column.sort, calc: column.calc, dir: sort.dir } : null;
    const last = this.sortedBy;
    if (by?.sort === last?.sort && by?.calc === last?.calc && by?.dir === last?.dir) {
      return undefined;
    }
    this.sortedBy = by;
    if (!sort || !column?.sort) {
      return this.store?.setSort(null);
    }
    const groups = column.calc
      ? { value: (group: Group<R>) => group.totals[column.id], dir: sort.dir }
      : null;
    return this.store?.setSort({ ...column.sort, dir: sort.dir }, groups);
  }

  private createStore(source: TreeSource<R>): void {
    this.calcsChanged();
    this.store = new GridStore<R>(source, {
      scheduler: this.scheduler,
      expanded: this.expanded,
      calcs: this.calcs,
      groupBy: this.groupBy,
    });
    this.data.follow(this.store);
    if (this.filters.length) {
      this.background(this.store.setFilters(this.filters), 'build');
    }
    if (this.sort) {
      this.background(this.applySort(), 'build');
    }
  }

  /**
   * Collects the calcs of the shown columns, and of the sorted one, which orders the groups;
   * true when any differs from the last set. A hidden column's total is never read.
   */
  private calcsChanged(): boolean {
    const next: Record<string, NonNullable<GridColumn<R>['calc']>> = {};
    for (const column of this.columns) {
      if (column.calc && (!column.hidden || column.id === this.sort?.column)) {
        next[column.id] = column.calc;
      }
    }
    const names = Object.keys(next);
    const same =
      names.length === Object.keys(this.calcs).length &&
      names.every((name) => this.calcs[name] === next[name]);
    this.calcs = next;
    return !same;
  }

  private visibleColumns(): GridColumn<R>[] {
    if (this.shownColumns?.from !== this.columns) {
      this.shownColumns = { from: this.columns, shown: shown(this.columns) };
    }
    return this.shownColumns.shown;
  }

  private makeView(): void {
    const scroller = this.scrollerRef.value;
    const body = this.bodyRef.value;
    if (!scroller || !body) {
      return;
    }
    this.view = new GridView<R>({
      scroller,
      body,
      rowHeight: this.rowHeight,
      lines: this.rowLines ?? undefined,
      lineHeight: () => this.treeLineHeight(),
      rowIndexStart: 2,
      onDraw: () => {
        this.fitColumns();
        this.syncActive();
      },
      painter: litPainter(() => ({
        columns: this.paintBeforeSource?.columns ?? this.visibleColumns(),
        isSelected: (target) => sameTarget(this.selected, target),
        marked: this.marked,
        rowClass: this.paintBeforeSource ? this.paintBeforeSource.rowClass : this.rowClass,
      })),
    });
    this.view.setFind(this.found);
  }

  /** The height a further line of tree cell text adds, from a hidden 1-line and 2-line cell. */
  private treeLineHeight(): number {
    const body = this.bodyRef.value;
    if (!body) {
      return 0;
    }
    const probe = document.createElement('div');
    probe.className = 'cell tree';
    probe.style.cssText = 'position: absolute; visibility: hidden; white-space: pre;';
    probe.textContent = 'x';
    body.append(probe);
    const one = probe.getBoundingClientRect().height;
    probe.textContent = 'x\nx';
    const two = probe.getBoundingClientRect().height;
    probe.remove();
    return two - one;
  }

  private targetAt(index: number): RowTarget<R> | null {
    const rows = this.shown;
    return rows && index >= 0 && index < rows.size ? rows.targetAt(index) : null;
  }

  private indexOfSelected(): number {
    const rows = this.shown;
    const selected = this.selected;
    if (!rows || selected === null) {
      return -1;
    }
    const at = this.selectedAt;
    const there = this.targetAt(at);
    if (there !== null && sameTarget(selected, there)) {
      return at;
    }
    if (this.missedIn === rows) {
      return -1;
    }
    this.selectedAt = rows.indexOf(selected);
    this.missedIn = this.selectedAt < 0 ? rows : null;
    return this.selectedAt;
  }

  private select(target: RowTarget<R> | null, index = -1, user = false): void {
    this.selections++;
    this.selected = target;
    this.selectedAt = index;
    this.missedIn = null;
    this.activeHead = -1;
    this.view?.repaint();
    this.syncActive();
    const entry = index >= 0 ? this.shown?.rowAt(index) : undefined;
    this.emit<GridSelectDetail<R>>('lv-grid-select', {
      row: entry !== undefined && !(entry instanceof Group) ? entry : null,
      target,
      user,
    });
  }

  /**
   * Points `aria-activedescendant` at the active header, or at the selected row once it is
   * painted, so a screen reader follows the keys. A reader reads a change to it, not the
   * row's later arrival.
   */
  private syncActive(): void {
    const scroller = this.scrollerRef.value;
    const at = this.indexOfSelected();
    const id = at >= 0 && !this.failure ? rowId(at) : null;
    if (this.activeHead >= 0) {
      scroller?.setAttribute('aria-activedescendant', headId(this.activeHead));
    } else if (id !== null && (this.renderRoot as ShadowRoot).getElementById(id)) {
      if (scroller?.getAttribute('aria-activedescendant') !== id) {
        scroller?.setAttribute('aria-activedescendant', id);
      }
    } else {
      scroller?.removeAttribute('aria-activedescendant');
    }
  }

  private syncExpansion(rows: RowView<R>): void {
    const next = expansionOf(rows);
    if (
      next.canExpand !== this.lastExpansion.canExpand ||
      next.canCollapse !== this.lastExpansion.canCollapse
    ) {
      this.lastExpansion = next;
      this.emit<GridExpansion>('lv-grid-expansion-change', next);
    }
  }

  private async toggleAt(index: number, expanded?: boolean): Promise<void> {
    const target = this.targetAt(index);
    if (target === null) {
      return;
    }
    const opened = (await this.store?.toggle(target, expanded)) ?? false;
    // Read the row after the toggle: the rows on screen can be older than the store's.
    const rows = this.store?.snapshot().rows;
    const entry = opened && rows ? rows.rowAt(rows.indexOf(target)) : undefined;
    if (entry !== undefined && !(entry instanceof Group)) {
      this.emit<GridRowDetail<R>>('lv-grid-expand', { row: entry });
    }
  }

  private bringIntoView(index: number, always: boolean): void {
    if (always || !this.inView(index)) {
      this.view?.scrollToIndex(index);
    }
    if (this.fitRows) {
      // A fitted grid scrolls with the page, which its scroller cannot see; the host stands in for an unpainted row.
      (this.paintedRow(index) ?? this).scrollIntoView({ block: 'nearest' });
    }
  }

  private paintedRow(index: number): HTMLElement | null {
    return (
      this.bodyRef.value?.querySelector<HTMLElement>(
        `:scope > [data-index="${index}"]:not([hidden])`,
      ) ?? null
    );
  }

  /** Whether the painted row at `index` shows whole, between the header and the totals. */
  private inView(index: number): boolean {
    const scroller = this.scrollerRef.value;
    const row = this.paintedRow(index);
    if (!scroller || !row) {
      return false;
    }
    const box = row.getBoundingClientRect();
    const frame = scroller.getBoundingClientRect();
    const top = scroller.querySelector(':scope > .head')?.getBoundingClientRect().bottom;
    const bottom = scroller.querySelector(':scope > .foot')?.getBoundingClientRect().top;
    return box.top >= (top ?? frame.top) && box.bottom <= (bottom ?? frame.bottom);
  }

  /** The index of the row element an event came from, or -1. */
  private indexFrom(e: Event): number {
    const row = (e.target as Element | null)?.closest<HTMLElement>('[role="row"]');
    return row?.dataset.index === undefined ? -1 : Number(row.dataset.index);
  }

  private dataRow(index: number): R | null {
    const entry = index >= 0 ? this.shown?.rowAt(index) : undefined;
    return entry === undefined || entry instanceof Group ? null : entry;
  }

  private isToggle(e: Event, index: number): boolean {
    return (
      this.targetAt(index) instanceof Group || !!(e.target as Element).closest('[data-toggle]')
    );
  }

  /** A second press on a twisty is another toggle, not a word to select. */
  private readonly onMouseDown = (e: MouseEvent): void => {
    const index = this.indexFrom(e);
    if (e.detail > 1 && index >= 0 && this.isToggle(e, index)) {
      e.preventDefault();
    }
  };

  private readonly onClick = (e: MouseEvent): void => {
    if (this.followingLink) {
      return;
    }
    const index = this.indexFrom(e);
    if (index < 0) {
      return;
    }
    const target = this.targetAt(index);
    if (target === null) {
      return;
    }
    if (this.isToggle(e, index)) {
      this.background(this.toggleAt(index), 'toggle');
    } else if (window.getSelection()?.type === 'Range') {
      // A drag that selected text is a copy in the making, not a click on a row.
      return;
    } else if (sameTarget(this.selected, target)) {
      this.select(null, -1, true);
    } else {
      this.select(target, index, true);
    }
    this.scrollerRef.value?.focus({ preventScroll: true });
  };

  private readonly onKey = (e: KeyboardEvent): void => {
    // Keys from a control inside a cell are that control's.
    if (e.target !== this.scrollerRef.value) {
      return;
    }
    const key = gridKey(e);
    const rows = this.shown;
    if (!key || !rows || this.failure) {
      return;
    }
    e.preventDefault();
    if (key === 'copy') {
      this.background(this.copy(), 'copy');
      return;
    }
    if (this.activeHead >= 0) {
      this.onHeadKey(key, e.shiftKey);
      return;
    }
    const at = this.indexOfSelected();
    const toHead = rows.size === 0 ? key === 'up' || key === 'home' : key === 'up' && at === 0;
    if (toHead) {
      if (this.visibleColumns().length > 0) {
        this.moveHead(0);
      }
      return;
    }
    if (key === 'activate' || key === 'toggle') {
      if (at >= 0) {
        this.activate(at, key);
      }
      return;
    }
    if (at < 0) {
      if (rows.size > 0 && key !== 'left' && key !== 'right') {
        this.selectAndShow(key === 'up' || key === 'pageUp' || key === 'end' ? rows.size - 1 : 0);
      }
      return;
    }
    const page = key === 'pageUp' || key === 'pageDown' ? this.pageSize(at, key) : 1;
    const intent = navigate(rows, at, key, page);
    if (intent?.kind === 'select') {
      this.selectAndShow(intent.index);
    } else if (intent) {
      this.background(this.toggleAt(intent.index, intent.kind === 'expand'), 'toggle');
    }
  };

  /** Keys on the header row: move along it, sort, resize, or go back down to the rows. */
  private onHeadKey(key: NonNullable<ReturnType<typeof gridKey>>, shift: boolean): void {
    const columns = this.visibleColumns();
    const column = columns[this.activeHead];
    if (!column) {
      return;
    }
    if (shift && (key === 'left' || key === 'right')) {
      if (column.resizable !== false) {
        const width =
          this.widths.get(column.id) ??
          this.headCell(this.activeHead)?.getBoundingClientRect().width ??
          0;
        this.setColumnWidth(column.id, width + (key === 'right' ? RESIZE_STEP : -RESIZE_STEP));
        if (this.widths.get(column.id) !== width) {
          this.resized(column);
        }
      }
      return;
    }
    switch (key) {
      case 'left':
        this.moveHead(Math.max(0, this.activeHead - 1));
        break;
      case 'right':
        this.moveHead(Math.min(columns.length - 1, this.activeHead + 1));
        break;
      case 'home':
        this.moveHead(0);
        break;
      case 'end':
        this.moveHead(columns.length - 1);
        break;
      case 'activate':
      case 'toggle':
        this.cycleSort(column);
        break;
      case 'down':
      case 'pageDown':
        this.moveHead(-1);
        if (this.indexOfSelected() < 0 && (this.shown?.size ?? 0) > 0) {
          this.selectAndShow(0);
        }
        break;
      default:
    }
  }

  private moveHead(index: number): void {
    this.activeHead = index;
    this.syncActive();
  }

  private headCell(index: number): HTMLElement | null {
    return (this.renderRoot as ShadowRoot).getElementById(headId(index));
  }

  /**
   * The menu key or Shift+F10 fires `contextmenu` on the focused treegrid itself: opens the
   * menu of the active header, or of the selected row, placed under it. A host that shows
   * its menu cancels the event it is given, and so the browser's.
   */
  private readonly onKeyMenu = (e: MouseEvent): void => {
    // Chromium gives a key's menu button -1, and a click's (as on the scrollbar) 2.
    if (e.target !== this.scrollerRef.value || e.button >= 0) {
      return;
    }
    const at = this.indexOfSelected();
    let cell =
      this.activeHead >= 0 ? this.headCell(this.activeHead) : at >= 0 ? this.paintedRow(at) : null;
    if (!cell && this.activeHead < 0 && at >= 0) {
      // The row is scrolled away: bring it back, with the menu under the header meanwhile.
      this.view?.scrollToIndex(at, 'auto');
      cell = this.scrollerRef.value?.querySelector<HTMLElement>(':scope > .head') ?? null;
    }
    if (!cell) {
      return;
    }
    const box = cell.getBoundingClientRect();
    const event = new MouseEvent('contextmenu', {
      clientX: box.left,
      clientY: box.bottom,
      cancelable: true,
    });
    const column = this.visibleColumns()[this.activeHead];
    if (column) {
      this.headerMenu(column.id, event);
    } else {
      this.rowMenu(at, event);
    }
    if (event.defaultPrevented) {
      e.preventDefault();
    }
  };

  private selectAndShow(index: number): void {
    this.select(this.targetAt(index), index, true);
    this.view?.scrollToIndex(index, 'auto');
  }

  private headerMenu(column: string, event: MouseEvent): void {
    this.emit<GridHeaderContextDetail>('lv-grid-header-context', { column, event });
  }

  private rowMenu(index: number, event: MouseEvent): void {
    this.emit<GridContextDetail<R>>('lv-grid-context', { row: this.dataRow(index), event });
  }

  /** Enter follows the row's link where it has one; else Enter and Space open or close it. */
  private activate(index: number, key: 'activate' | 'toggle'): void {
    const link = key === 'activate' ? this.paintedRow(index)?.querySelector('a[href]') : null;
    if (link instanceof HTMLElement) {
      this.followingLink = true;
      link.click();
      this.followingLink = false;
    } else if (this.shown?.hasChildrenAt(index)) {
      this.background(this.toggleAt(index), 'toggle');
    }
  }

  /**
   * How many rows a page key moves from `at`, so the rows it passes fit between the header
   * and the totals, in the part of the grid on screen.
   */
  private pageSize(at: number, key: 'pageUp' | 'pageDown'): number {
    const scroller = this.scrollerRef.value;
    if (!scroller) {
      return 1;
    }
    const frame = scroller.getBoundingClientRect();
    const onScreen = Math.min(frame.bottom, window.innerHeight) - Math.max(frame.top, 0);
    const edges = [':scope > .head', ':scope > .foot'].reduce(
      (sum, selector) =>
        sum + (scroller.querySelector(selector)?.getBoundingClientRect().height ?? 0),
      0,
    );
    const height = Math.min(scroller.clientHeight, onScreen) - edges;
    return Math.max(1, this.view?.pageRows(at, height, key) ?? 1);
  }

  private readonly onContextMenu = (e: MouseEvent): void => {
    const index = this.indexFrom(e);
    if (index >= 0) {
      this.rowMenu(index, e);
    }
  };

  private readonly onHover = (e: PointerEvent): void => {
    const index = this.indexFrom(e);
    if (index !== this.hovered) {
      this.hovered = index;
      this.emit<GridRowDetail<R>>('lv-grid-locate', { row: this.dataRow(index) });
    }
  };

  private readonly onLeave = (): void => {
    this.hovered = -1;
    this.emit<GridRowDetail<R>>('lv-grid-locate', { row: null });
  };

  /** A build's error is reported from its snapshot, once, so its rejections are not. */
  private background(work: Promise<unknown> | undefined, action: GridErrorDetail['action']): void {
    work?.catch((error: unknown) => {
      if (error !== this.store?.snapshot().failed?.error) {
        this.report(error, action);
      }
    });
  }

  private report(error: unknown, action: GridErrorDetail['action']): void {
    if (this.emit<GridErrorDetail>('lv-grid-error', { error, action }, true)) {
      queueMicrotask(() => {
        throw error;
      });
    }
  }

  /**
   * Bubbles, but is not composed: it stays inside the host's shadow root. False when a
   * listener cancelled it.
   */
  private emit<T>(type: string, detail: T, cancelable = false): boolean {
    return this.dispatchEvent(new CustomEvent<T>(type, { detail, bubbles: true, cancelable }));
  }
}
