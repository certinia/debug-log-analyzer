/*
 * Copyright (c) 2022 Certinia Inc. All rights reserved.
 */
import '#vscode-elements/vscode-toolbar-button.js';
import { consume } from '@lit/context';
import { LitElement, css, html, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { ref } from 'lit/directives/ref.js';
import { logContext } from '#core/log/logContext.js';
import type { LogStore } from '#core/log/LogStore.js';

import '../../../components/ContextMenu.js';
import type { ContextMenu } from '../../../components/ContextMenu.js';
import { LocatedRowIds } from '../../../components/locatedRow.js';
import { InspectorTabController } from '../../../components/InspectorTabController.js';
import { revealFirstOf } from '../../../components/inspectorTab.js';
import { SelectionEchoGuard } from '#core/events/SelectionEchoGuard.js';
import { SubscriptionController } from '#core/events/SubscriptionController.js';
import { isVisible, setChanged } from '#core/utility/Util.js';
import {
  ColumnSettingsController,
  heldColumnTarget,
} from '../../../components/ColumnSettingsController.js';
import { exportCsv } from '../../../components/grid/exportCsv.js';
import { FindController } from '../../find/FindController.js';
import { GridColumnMenuController } from '../../../components/GridColumnMenuController.js';
import {
  columnViewSelect,
  gridGroupControls,
  gridToolbarActions,
  handGridToExpandButton,
} from '../../../components/gridToolbar.js';
import {
  hiddenAfterGoTo,
  HiddenRowController,
  hiddenRowNoteStyles,
} from '../../../components/grid/hiddenRowNote.js';
import type { GridColumn, GroupBy, RowFilter, RowKey, TreeSource } from '../../../grid/index.js';
import type { FilterRange } from '../../../components/grid/MinMax.js';
import {
  callTreeFilters,
  clearedFilters,
  NO_FILTERS,
  RowFilterCache,
  type CallTreeFilterInputs,
} from '../../call-tree/grid/rowFilters.js';
import { CALL_TREE_VIEWS } from '../../../components/grid/ColumnViews.js';
import '../../call-tree/grid/CallTreeGrid.js';
import type { CallTreeGrid } from '../../call-tree/grid/CallTreeGrid.js';
import {
  BOTTOM_UP_FILTER_FIELDS,
  BOTTOM_UP_WITHOUT_DETAILS,
  BOTTOM_UP_GROUPS,
  BOTTOM_UP_SORT,
  CALL_TREE_COLUMN_SETTINGS,
  bottomUpColumns,
  bottomUpGroupBy,
  mergedLines,
  openType,
} from '../../call-tree/grid/columns.js';
import { reportedUsageOf } from '../../call-tree/utils/reportedUsage.js';
import { inspectorRowEvents } from '../../call-tree/grid/inspectorRowEvents.js';
import { MergedTree } from '../../call-tree/grid/mergedRows.js';
import type { BottomUpRow } from '../../call-tree/utils/Aggregation.js';
import { wireCategoryColoring } from '../../call-tree/utils/CategoryColoring.js';

// styles
import { globalStyles } from '../../../styles/global.styles.js';

// Components
import '../../../components/datagrid-facet-filter.js';
import '../../../components/datagrid-filter-bar.js';
import '../../../components/datagrid-range-filter.js';
import '../../../components/OverflowList.js';
import '../../../components/GridSkeleton.js';

@customElement('analysis-view')
export class AnalysisView extends LitElement {
  static styles = [
    globalStyles,
    hiddenRowNoteStyles,
    css`
      :host {
        height: 100%;
        width: 100%;
        display: flex;
        /* inset previously provided by the tab panel's padding */
        padding: var(--lana-space-md) var(--lana-space-xs);
        box-sizing: border-box;
      }

      .analysis-view {
        display: flex;
        flex-direction: column;
        height: 100%;
        width: 100%;
      }

      #analysis-table-container {
        height: 100%;
        width: 100%;
        min-height: 0;
        min-width: 0;
      }
    `,
  ];

  /** The log on screen, from the app root. */
  @consume({ context: logContext, subscribe: true })
  @property({ attribute: false })
  logStore: LogStore | null = null;

  @state()
  private _source: TreeSource<BottomUpRow> | null = null;
  @state()
  private _rowLines: ((row: BottomUpRow) => number) | null = null;
  @state()
  private _columns: GridColumn<BottomUpRow>[] = [];
  @state()
  private _groupBy: GroupBy<BottomUpRow> | null = null;
  @state({ hasChanged: setChanged })
  private _marked: ReadonlySet<RowKey> = new Set();
  @state()
  private _colorize = false;
  @state()
  private _filterInputs: CallTreeFilterInputs = NO_FILTERS;
  private readonly _filterCache = new RowFilterCache();
  private readonly _hiddenRows = new HiddenRowController(this, {
    grid: () => this.grid,
    onClear: async ({ eventId }) => {
      this._filterInputs = clearedFilters(this._filterInputs);
      await this._revealEventId(eventId, new AbortController().signal);
    },
  });

  grid: CallTreeGrid<BottomUpRow> | null = null;
  private _tree: MergedTree<BottomUpRow> | null = null;
  private _built: Promise<void> | null = null;
  private _builds = new AbortController();

  // A render binds `_columns` to the grid again, so the column view writes there, not to the grid.
  private readonly _columnTarget = heldColumnTarget<BottomUpRow>(
    () => this._columns,
    (columns) => (this._columns = columns),
    () => this.grid,
  );
  private readonly _settings = new ColumnSettingsController(this, {
    ...CALL_TREE_COLUMN_SETTINGS,
    targets: () => [this._columnTarget],
  });
  private readonly _menus = new GridColumnMenuController({
    target: this._columnTarget,
    menu: () => this.renderRoot.querySelector<ContextMenu>('context-menu'),
    columns: this._settings,
  });

  /** Guards the programmatic select made on the inspector's behalf. */
  private _echoGuard = new SelectionEchoGuard();
  private _locateIds = new LocatedRowIds();
  // Its own memo: one shared with the mark would drop the picked frames on each reveal.
  private _revealIds = new LocatedRowIds();

  private readonly _finder = new FindController(this, {
    targets: () => (this.grid ? [this.grid] : []),
  });

  private readonly _subscriptions = new SubscriptionController(this, () => [
    wireCategoryColoring(this, (on) => (this._colorize = on)),
  ]);

  private readonly _inspector = new InspectorTabController(this, 'analysis', {
    // A row is a method bucket rather than one event, so a frame is translated
    // into the paths of the rows it heads.
    mark: (eventIds) => this._markLocated(eventIds),
    // An inspector finding names one event; the grid holds it in the bucket for
    // its method, so that bucket is what gets revealed.
    reveal: (eventId, signal) => this._revealEventId(eventId, signal),
    // The grid reports the clear itself, which is what reaches the inspector.
    clear: () => this.grid?.deselect(),
    // A row buckets calls, so a merged pick moves to the first of them.
    revealMerged: revealFirstOf((eventId, signal) => this._revealEventId(eventId, signal)),
  });

  /**
   * Mark the buckets that hold `eventIds`. The grid ranks methods and expands
   * to their callers, so one frame heads a row at every caller depth it sits in.
   */
  private _markLocated(eventIds: readonly number[]): void {
    const pathIds = this._locateIds.idsFor(this.logStore, eventIds, 'callers');
    this._marked = this._tree?.marked(pathIds) ?? new Set();
  }

  /**
   * Select the bucket holding `eventId` and scroll it into view. Guarded, so the
   * inspector keeps the findings it was clicked in rather than being rebuilt around
   * the row it just asked for.
   */
  private async _revealEventId(eventId: number, signal: AbortSignal): Promise<void> {
    this._hiddenRows.invalidate();
    const store = this.logStore;
    // A new log's build starts in `updated`, and its rows reach the grid in the render after it.
    await this.updateComplete;
    // A failed build stays in `_built` until the next log, so it must not fail every reveal.
    await this._built?.catch(() => undefined);
    await this.updateComplete;
    if (signal.aborted || store !== this.logStore) {
      return;
    }
    const { grid, _tree: tree } = this;
    const pathIds = this._revealIds.idsFor(this.logStore, [eventId], 'callers');
    const row = tree?.rowFor(pathIds);
    if (!grid || !tree || !row) {
      return;
    }

    // With Details off only frames show, so the buckets for debug lines, thrown
    // exceptions and query plans are filtered out — exactly the events a finding
    // points at. Turn the filter off rather than reveal nothing.
    if (!this._filterInputs.details && !BOTTOM_UP_WITHOUT_DETAILS.test(row)) {
      this._filterInputs = { ...this._filterInputs, details: true };
      await this.updateComplete;
    }

    if (signal.aborted) {
      return;
    }

    // Taken after the Details change, which invalidates every go-to before it.
    const current = this._hiddenRows.begin();
    const path = tree.pathTo(pathIds);
    const result = await this._echoGuard.runAsync(() =>
      grid.goTo(path, { scrollIfVisible: false }),
    );
    if (!signal.aborted && current() && tree === this._tree) {
      this._hiddenRows.show(
        hiddenAfterGoTo({ eventId, path, result, selectedKey: grid.selectedKey }),
      );
    }
  }

  willUpdate(changedProperties: PropertyValues): void {
    // A filter change can show the row, or hide another.
    if (changedProperties.has('_filterInputs')) {
      this._hiddenRows.invalidate();
    }
    if (this.logStore && changedProperties.get('logStore') && this._built) {
      // The mark and the bar name rows of the old log.
      this._marked = new Set();
      this._hiddenRows.invalidate();
    }
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    // The inspector stops reporting on detach, so the empty mark of a pointer leaving may never come.
    this._marked = new Set();
  }

  updated(changedProperties: PropertyValues): void {
    if (!this.logStore || !changedProperties.has('logStore')) {
      return;
    }
    if (!changedProperties.get('logStore')) {
      this._buildWhenVisible();
    } else if (this._built) {
      // The grid keeps its sort, widths, group and filters. Its selection named rows of the old log.
      this.grid?.deselect();
      this._builds.abort();
      this._builds = new AbortController();
      this._built = this._build(this.logStore);
    }
  }

  render() {
    return html`
      <div class="analysis-view">
        ${this._hiddenRows.renderStatus()}
        <datagrid-filter-bar>
          ${columnViewSelect({
            id: 'column-view',
            views: CALL_TREE_VIEWS,
            columns: this._settings,
          })}

          <overflow-list slot="filters" menu-heading="Filters" icon="filter">
            <datagrid-facet-filter
              label="Namespace"
              .values="${this.logStore?.log.namespaces ?? []}"
              .selected="${this._filterInputs.namespaces}"
              @datagrid-facet-change="${(e: CustomEvent<{ selected: string[] }>) =>
                (this._filterInputs = { ...this._filterInputs, namespaces: e.detail.selected })}"
            ></datagrid-facet-filter>
            <datagrid-range-filter
              label="Total Time"
              unit="ms"
              .range="${this._filterInputs.total}"
              @datagrid-range-change="${(e: CustomEvent<{ range: FilterRange }>) =>
                (this._filterInputs = { ...this._filterInputs, total: e.detail.range })}"
            ></datagrid-range-filter>
            <datagrid-range-filter
              label="Self Time"
              unit="ms"
              .range="${this._filterInputs.self}"
              @datagrid-range-change="${(e: CustomEvent<{ range: FilterRange }>) =>
                (this._filterInputs = { ...this._filterInputs, self: e.detail.range })}"
            ></datagrid-range-filter>
            <button
              type="button"
              class="filter-control pill-toggle"
              aria-pressed="${this._filterInputs.details}"
              title="Show Detail Events"
              @click="${() =>
                (this._filterInputs = {
                  ...this._filterInputs,
                  details: !this._filterInputs.details,
                })}"
            >
              Details
            </button>
          </overflow-list>

          ${gridGroupControls({
            grid: this.grid,
            group: {
              id: 'groupby-dropdown',
              labels: BOTTOM_UP_GROUPS.map(({ label }) => label),
              onChange: (label) => (this._groupBy = bottomUpGroupBy(label)),
            },
          })}
          ${gridToolbarActions({
            openColumns: this._menus.open,
            exportToCSV: () => void (this.grid && exportCsv(this.grid, 'analysis.csv')),
            copyToClipboard: () => void this.grid?.copy(),
          })}
        </datagrid-filter-bar>

        <div id="analysis-table-container">
          ${this._hiddenRows.renderNote()}
          ${this._source ? this._renderGrid() : html`<grid-skeleton></grid-skeleton>`}
        </div>
        <context-menu
          @menu-select="${(e: CustomEvent<{ itemId: string }>) => this._menus.select(e.detail.itemId)}"
        ></context-menu>
      </div>
    `;
  }

  private _renderGrid() {
    return html`
      <lv-call-tree-grid
        ${ref(this._gridMounted)}
        ?category-colorize="${this._colorize}"
        .label="${'Analysis'}"
        .placeholder="${'No Analysis Available'}"
        .source="${this._source}"
        .columns="${this._columns}"
        .filters="${this._filters()}"
        .sort="${BOTTOM_UP_SORT}"
        .rowLines="${this._rowLines}"
        .groupBy="${this._groupBy}"
        .marked="${this._marked}"
        @lv-grid-select="${this._rowEvents.select}"
        @lv-grid-locate="${this._rowEvents.locate}"
        @lv-grid-reshape="${() => void this._finder.rerun()}"
        @lv-grid-header-context="${this._menus.headerContext}"
      ></lv-call-tree-grid>
    `;
  }

  private _filters(): RowFilter<BottomUpRow>[] {
    return callTreeFilters(
      this._filterInputs,
      BOTTOM_UP_FILTER_FIELDS,
      this._filterCache,
      'analysis',
    );
  }

  private readonly _gridMounted = (el?: Element): void => {
    this.grid = (el as CallTreeGrid<BottomUpRow> | undefined) ?? null;
    handGridToExpandButton(this.renderRoot, this.grid);
  };

  private _buildWhenVisible(): void {
    void isVisible(this).then((visible) => {
      const store = this.logStore;
      if (store && visible) {
        this._built ??= this._build(store);
      }
    });
  }

  private async _build(store: LogStore): Promise<void> {
    const { signal } = this._builds;
    const tree = await MergedTree.bottomUp(store, { signal });
    const reported = await reportedUsageOf(store.log);
    // A newer log can load while the usage resolves.
    if (!tree || signal.aborted) {
      return;
    }
    this._tree = tree;
    this._columns = bottomUpColumns(store.log, { openType, reported });
    this._rowLines = mergedLines(store.log);
    this._settings.applyTo(this._columnTarget);
    this._source = tree.source;
  }

  // A row ranks a method by self time and opens to its callers, so the inspector reads it as callers.
  private readonly _rowEvents = inspectorRowEvents<BottomUpRow>({
    source: 'analysis',
    store: () => this.logStore,
    view: () => 'callers',
    data: (row) => row,
    parentOf: (row) => this._tree?.parentOf(row),
    echoGuard: this._echoGuard,
    dropPick: () => this._inspector.dropPick(),
  });
}
