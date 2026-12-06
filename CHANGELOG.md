# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- 🎚️ **Log levels filters**: each level in the header dropdowns says what it adds to the log, such as Methods for `APEX_CODE` `FINE`. ([#530])

### Changed

- ⚡ **Table scrolling**: a fast scroll in the Call Tree, Analysis and Database tables draws each frame 15% faster.

### Fixed

- 💬 **Tooltips**: a control shows its tooltip each time you hover it, and when a key moves focus to it. It showed only some of the time.
- 📈 **Timeline**: the chart draws once its pane grows, after it opened too short to draw in.
- 🧮 **Table percentages**: a share shows its real decimals, such as 12.50%. It showed 13.00%.
- 🌗 **High contrast**: the bars behind table values show when Windows high contrast is on.
- 🔽 **Dropdowns**: the highlight follows the pointer over an option's text, not only its edges.
- 🎚️ **Log levels filters**: Enter no longer picks a level the log was not captured at.

## [1.24.1] - 2026-11-19

### Fixed

- 📂 **Opening logs**: open a log with a `%` in its path, and a local log from a WSL, SSH or dev container window. Both failed with "Could not read log". ([#752])
- 📥 **Retrieve Apex Log**: the log list opens again after an update to the Salesforce Services extension.

## [1.24.0] - 2026-11-02

### Added

- 🔍 **Retrieve Apex Log**: search for text inside org logs from the log list. ([#594])
  - Logs you already downloaded are searched as you type.
  - The search row downloads the newest 5 logs from the org, then 50 more per press.
  - **Log: Clear Apex Log Cache** frees the space. Logs downloaded but not opened are kept in workspace storage and cleaned up on their own.
- 🎚️ **Log levels filters**: filter the log to a lower debug level per category from the header. ([#530])
- 🔦 **Timeline legend**: hover a category to highlight frames in the timeline, select to keep. ([#917])
- 🪜 **Expand and collapse**: the Call Tree and Analysis tables open or close one level per click, and the Database tables open or close all groups. ([#1204])
  - The split button still has Expand All and Collapse All.
- 🧮 **New limit columns**: show the SOQL, DML and SOSL usage Salesforce reported beside the counts we actually saw in the Call Tree and Analysis tables.
- ↔️ **Table columns**: columns fit their content and fill the table, and the column menu can autosize or reset them.
- 🔎 **Analysis filters**: filter the Analysis table by namespace, total time and self time, as in the Call Tree Bottom-Up view. ([#1209])
- 🔲 **Inspector sections**: maximize one section to fill the inspector, then restore the others as they were.
- 📋 **Inspector menu**: show, hide or reset sections from the header, or reset the inspector's size. Double-clicking its edge resets the size too.
- 💡 **Log level hints**: more feedback when a specific log level is needed to show information. ([#259])

### Changed

- ⚡ **Timeline performance**: large logs are ready 12× faster, use 90% less memory and search ~2× faster, measured on a 100 MB log. ([#1237])
- ⚡ **Parser performance**: logs parse 7× faster and hold 98% less memory, down from 0.9 s to 0.13 s and 1.0 GB to 23 MB on a 100 MB log. ([#1231])
- ⚡ **UI performance**: many components, including the tab views and Inspector sections, appear up to 80× faster on large logs.
- ⚡ **Call Tree and Analysis performance**: open faster, measured on a 19 MB log. ([#1225])
  - Bottom-Up opens ~2× faster, with no extra memory when Analysis shows it too.
  - Aggregated opens ~3.5× faster.
- ⚡ **Table performance**: the Call Tree, Analysis, Database and Inspector tables respond up to 30× faster on large logs and use 93% less memory. ([#1169])
  - Sort, expand and filter take under 0.2 s, group by is up to 9× faster, column resize is smooth and Find never freezes the table.
- 🔍 **Find**: a more consistent and natural find experience. ([#986])
  - Matches highlight as you type, and typing goes to the nearest visible match.
  - The current match stands out from the other matches, as it does in the editor.
  - Searches persist after a sort, filter, group by, column change or view switch, and match group header text too.
- 📤 **Copy and export**: work on every table, Analysis and Bottom-Up included, and take all filtered rows, not just the visible ones, with their depth. ([#1110])
- 🔭 **Timeline inspector**: the summary, call tree included, changes to reflect what is currently visible. ([#875])
- 🧹 **Details filter**: with Details off, the Call Tree, Analysis and Inspector show every method, query and DML, even one that took no time, and hide debug lines and variables. ([#1234])
  - Exceptions and limit usage stay in Time Order and Aggregated, and show in Bottom-Up and Analysis only with Details on.
  - Picking a type that shows only with Details turns Details on, and back off when you pick a type that does not, unless Details was on already.
- ✂️ **Truncation**: each skipped section states how much of the log it dropped.
- 🏷️ **Categories**: every row in the Call Tree and Analysis has a category, debug lines and variables included. ([#1244])
  - Visualforce frames show as System
- 🪪 **Call tree**: the `USER_INFO` line shows as a row.
- 🧮 **Limit strip**: the tooltip always shows the seen count when it differs from the usage Salesforce reported, not only where it is lower.
- 🎯 **Entry point**: the header names the longest and counts the rest, and its tooltip lists the top five.
- 📚 **Multiple logs**: a file holding several logs shows the first and flags the rest.
- 🌊 **Flows**: names drop the `FLOW_START_INTERVIEWS :` and `WF_CRITERIA :` prefixes.
- 🎨 **Styling**: updated to be more consistent with VS Code

### Removed

- 🪓 **Breaking**: the legacy Timeline and all its settings are dropped.
- 🧹 **Breaking**: the `lana.inspector.size` setting is dropped. The inspector remembers the width you drag it to, and its height when docked at the bottom, on each machine instead.

### Fixed

- 🧰 **Toolbars**: components no longer overlap when resized.
- 🐛 **Go to Code**: errors for methods not found in the file are shown correctly.
- 🌊 **Flow errors**: multi-line errors show their message.
- 🗃️ **SOQL and SOSL**: every keyword in the current syntax is highlighted, and `SET OPTIONS` and `UPDATE TRACKING` start their own line when a query is pretty-printed.
- 🧭 **Go to event**: **Show in Log Analysis** and **Show in Timeline** always land on the right event, and Show in Log Analysis opens the right log.
  - In the raw log, folding and the outline go to the right event too, even when two events share a timestamp.
- ⏱️ **Timeline**: zoomed out, the tooltip names a frame under the pointer, not a longer one beside it, and search colours every cluster of tiny frames that holds a match.
- 🔬 **Variables**: a constructor's `this` names its class, not the outer class or the namespace. ([#1229])
- 🌳 **Hidden rows**: Go to Call Tree and Inspector findings say when the filters hide their row and offer to clear them, turning Details on when only Details hides it. ([#1211])
- 🌐 **Retrieve Apex Log**: in VS Code for the Web, when the org cannot be reached, the error names the CORS settings to change in the org. ([#1269])

## [1.22.1] - 2026-09-18

### Fixed

- 📈 **Governor usage over time**: the Inspector's charts drew a line between readings, which was misleading; they now step, on the same timescale and with the same blank unrecorded spans as the governor limits strip.

## [1.22.0] - 2026-09-18

### Added

- 🧭 **Inspector**: select a timeline frame, a table row or a statement to see its details, governor usage, call stack and subtree - or select nothing for a whole-log overview. Dock it left, right or bottom, and each tab keeps its own arrangement. ([#113] [#405] [#373] [#63])
  - **Reorder**: drag a section header, or press `Alt+Up` / `Alt+Down`.
  - **Choose sections**: right-click a header to tick sections on and off, or reset the list.
  - **Resize**: drag a divider; double-click one to restore the default sizes.
- 🔬 **Variables**: see the **Local** and **Static** variables in scope at the frame you selected, each holding the value it had at that point; an object opens into its fields. Pick a merged row and it compares its calls instead, which names varied and every value they held, with how many calls held each; hover a value to light those calls in the timeline and grids. Needs Apex Code at **FINEST**. ([#373])
- 🧠 **Heap analysis**: every method and call path reports heap three ways - **Net** (retained), **Gross** (allocated) and **Peak** (highest live) - so allocate-then-free churn no longer looks like a leak. ([#32])
- 🗄️ **Database governor limits**: SOQL, SOSL, DML and row counts show as `used / limit`, flagging queries that did not consume the limit, plus a dedicated SOSL table. ([#162])
- 🔴 **Timeline exception markers**: exceptions show as red lines, with a Throws count in method tooltips. ([#828])
- 🧰 **Filter bar**: Call Tree and Database filters sit in one toolbar - filter by namespace, object or caller namespace, or by a row count or time range. ([#873])
- 🗂️ **Choose your columns** in Call Tree, Analysis and Database: switch between presets, show or hide any column, and your choice is remembered. ([#298])
- 🏷️ **New columns**: Object on SOQL and DML, SOSL Count and Rows, Avg Self Time, a Self variant of every governor metric, and a SOQL Query Plan view. ([#298])
- 🪪 **Header**: shows the entry point, user and start time, with more detail on hover.
- 🌐 **VS Code for the Web**: open and analyse logs in vscode.dev, github.dev and Salesforce Web Console.

### Changed

- ⬆️ **Requires VS Code 1.102 or newer**.
- ⚠️ **Legacy Timeline settings deprecated**: `lana.timeline.legacy` and `lana.timeline.colors` now show as deprecated in Settings - the legacy Timeline goes in the next release, so switch now.
- 📊 **Governor columns** in the Call Tree and Analysis fill against what the transaction consumed, like the time columns beside them, so the path responsible for a metric stands out. **Gov Avg %** and **Gov Peak %** still measure headroom, and each tooltip still names the limit.
- 🎚️ **Governor figures**: the Inspector overview and the Database tab report each metric at its peak, the level the governor charges the transaction at, while the Timeline strip plots the value as recorded.
  - no limit is assumed where the log reports none instead the Timeline strip and the governor trends scale each
    metric to its own peak.
- 🎨 **Header bar**: Log problems and Notifications are redesigned cards that name the problem and its time and jump to the Call Tree; Help and Report an issue move into a `•••` menu.
- 🎨 **Timeline legend**: moved into the toolbar as colour chips, each showing the log's self time in that category.
- 📊 **Timeline frame details**: the hover panel sits against the frame, follows the pointer, never blocks clicks, and fits long SOQL so the `WHERE` stays visible. Turn it off with `lana.timeline.showTooltip`.
- 🔍 **Timeline zooming**: smooth and consistent on every platform - a Windows mouse wheel no longer over-zooms, and zooming back out returns you to where you started.
- ✂️ **Truncation markers** end where the log recovers, so sound sections are no longer flagged. ([#828])
- ⚡ **Timeline minimap** is ~25× faster and uses less memory.
- 📈 **Governor strip tooltips** keep a stable row order and always show `used / limit`, so figures no longer jump as you move the pointer. ([#827])
- ⚡ **Go to Code** is 6× to 10× faster in large projects. ([#834])
- 🏷️ **Call Tree names** drop the redundant `EVENT_TYPE:` prefix and say what a frame is - `(code unit)`, `(flow)`. Add the **Type** column back from the **Columns** menu.
- 🧱 **Table styling**: VS Code tree icons, rows indented under their group headings, a crisper header separator, columns sized to fit so nothing clips, and one consistent look across every table. ([#832] [#873])
- 🎛️ **Dropdowns** are searchable and compact, and carry the field and value together (e.g. `Group: Namespace`). ([#848])
- 💅 **UI** More closely matches VS Code styling in several areas. ([#576])

### Fixed

- 📏 **Timeline length**: the chart stopped at the last recorded frame instead of spanning the log - 10.8s of a 27.1s log - and now shades the part the log never recorded. ([#828])
- 📊 **Governor limits strip**: where the log recorded nothing, the strip drew its last reading across the gap as though it had been measured; the gap is now blank, and the tooltip names the reason and range. ([#828])
- 🗄️ **Flow database usage**: SOQL and DML run by a Flow or Process Builder element are now counted. Needs `WORKFLOW` at `FINER` or above. ([#871]).
- ⚡ **Timeline resize**: the Flame Chart flashed and trailed a frame behind as you dragged the window or the panel edge.
- 🖱️ **Governor limits strip**: reading across the 15px collapsed strip lost the tooltip on the smallest wobble; the hover now holds until the pointer is clear of it.
- 🐛 **Go to Code** matches methods with namespace or `System` qualified parameter types. ([#834])
- 🎨 **Theme switch**: Timeline and view colours update straight away instead of needing the log reopened.

## [1.20.1] - 2026-07-23

### Fixed

- 🪟 **Timeline on Windows**: fixed the Flame Chart failing to load due to fractional display scaling (125% / 150% / 175%) - zoom, pan and keyboard navigation all appeared unresponsive ([#863]).

## [1.20.0] - 2026-06-18

### Added

- ⚡ **Timeline**: A brand new **experimental** timeline Flame Chart built for massive logs and up to **7X faster**. ([#446] [#251] [#92] [#564])
  - **⚡ Performance**: Improved performance to handle huge Apex debug logs.
    - Zoom + pan are **7X faster** with smoother motion.
  - **Minimap**: Navigate massive logs at a glance with the new minimap overview. ([#245] [#446])
    - **Skyline Overview**: Density-based visualization shows stack depth and event distribution across the entire timeline. Color-coded categories and logarithmic opacity reveal hotspots instantly.
    - **Viewport Lens**: A window highlights exactly what's visible in the main timeline - both time range and depth. Drag to create zoom selections, resize edges to adjust, or teleport with `Cmd/Ctrl+Click`.
    - **Cursor Mirroring**: Hover on the minimap to see a guide line on the main timeline.
    - **Rich Interactions**:
      - **Drag anywhere** → draw a new zoom selection
      - **Drag lens edges** → resize the viewport
      - **Shift+Drag inside lens** → pan the viewport
      - **Cmd/Ctrl+Click** → instantly teleport the lens
      - **Scroll** → zoom (vertical) or pan (horizontal)
      - **Double-click** → reset to full timeline view
    - **Keyboard shortcuts** (when hovering minimap): Arrow keys pan, `W`/`S` zoom, `Home`/`End` jump, `0` resets.
  - **📊 Governor Limits Visualization**: New metric strip showing governor limit usage over time. ([#714])
    - **Traffic Light Coloring**: Instant visual feedback on limit consumption (safe/warning/critical/breach zones).
    - **Collapsed Mode**: Compact heat-style strip showing max usage across all metrics.
    - **Expanded Mode**: Full step chart with individual metric lines (click chevron or `Shift+Click` to toggle).
    - **Smart Tooltips**: Hover to see detailed breakdown with top metrics, always-visible core limits (CPU, Heap, SOQL, DML), and usage percentages.
    - **Tier Classification**: Metrics auto-classified by usage - Tier 1 (top 3), Tier 2 (>80%), Tier 3 (others aggregated).
    - **Synced Navigation**: Zoom, pan, and cursor synchronized with main timeline.
  - **Adaptive Frame Bucketing**: Reveals nested frame detail and stack structure as you zoom, automatically adjusting frame granularity to understand complex call hierarchies.
  - **Dynamic Frame Labels**: Labels automatically appear on timeline frames as you zoom and pan, making log scanning and navigation effortless without manually hovering to see event details. ([#92])
  - **Keyboard and Mouse Navigation**: Comprehensive interaction controls for the timeline. ([#573] [#366] [#296] [#295] [#535])
    - **Selection & Focus**:
      - **Frame Selection**: Click to select and highlight a frame without navigating away.
      - **Frame Navigation**: Arrow keys traverse the call stack (Up=child, Down=parent, Left/Right=siblings).
      - **Focus/Zoom to Frame**: Double-click or press `Enter`/`Z` to zoom and fit the selected frame. ([#535] [#295])
    - **Pan & Zoom**: ([#296])
      - **Zoom**: Scroll wheel (mouse-anchored), or `W`/`S`/`+`/`-` keys.
      - **Horizontal Pan**: `Alt/Option+Scroll`, trackpad swipe, `A`/`D` keys, or click and drag.
      - **Vertical Pan**: `Shift+Scroll` or `Shift+W`/`Shift+S` to pan through stack depth.
      - **Reset Zoom**: Press `Home` or `0` to reset zoom and fit all content.
      - **Area Zoom**: `Alt/Option+Drag` to select a time range and instantly zoom to fit it. ([#164])
    - **Measure Range**: `Shift+Drag` to measure the duration between two points; resize by dragging edges; double-click or click the zoom icon to zoom to the measured range. ([#164])
      - `Esc` or click empty space to dismis the range.
    - **Actions & Shortcuts**: ([#573] [#366])
      - **Jump to Call Tree**: Press `J` or `Cmd/Ctrl+Click` to navigate to the frame in the Call Tree.
      - **Context Menu**: Right-click for Go to Source, Copy Name, Copy Details, and Copy Call Stack.
      - **Copy**: `Cmd/Ctrl+C` copies the selected frame name.
      - **Marker Navigation**: Click markers to select; arrow Left/Right to navigate between markers.
      - **Clear Selection**: Press `Escape` to deselect the current frame or marker.
  - **⏱️ Time Axis Auto-Spacing**: Markers intelligently and naturally auto-space as you zoom.
  - **🕐 Wall-Clock Time**: Toggle between elapsed time and wall-clock time (HH:MM:SS.mmm) on the time axis. Click the clock button in the timeline toolbar to switch modes. Tooltips also show the wall-clock start → end time for each event. ([#685])
  - **🔍 Search + Highlight**: Dims non-matches for fast scanning.
  - **Timeline Categories**: Redesigned timeline categories for clearer, more meaningful event grouping. ([#98])
    - Apex (Apex code), Automation (Workflow, NBA), Callout, Code Unit, DML, SOQL, System (System, Visualforce), Validation
  - **🎨 Themes**:
    - 18 curated timeline themes plus the default theme has been improved for better contrast and readability.
    - Add your own multiple custom themes via **Settings -> Apex Log Analyzer -> Timeline -> Custom Themes**.
    - Fast theme switching via **Command Palette**: **Log: Timeline Theme** or **Settings -> Apex Log Analyzer -> Timeline -> Active Theme**.
  - **Full support for all original Timeline features** including:
    - Zoom and pan navigation (mouse + keyboard)
    - Search with result highlighting
    - Frame tooltips on hover
    - Markers for errors, skipped lines, and truncation
    - Click to navigate to Call Tree (now on key press of `J` or `Cmd/Ctrl+Click`)
  - **Legacy Support**: Toggle the legacy timeline anytime via **Settings -> Apex Log Analyzer -> Timeline -> Legacy**.
- 🌲 **Call Tree Views**: Detailed **Time Order**, **Aggregated**, and **Bottom-Up** views. ([#333])
  - **Time Order**: Chronological call stack for frame-by-frame execution flow.
  - **Aggregated**: Groups repeated calls to surface the highest-impact methods quickly.
  - **Bottom-Up**: Starts from callees and expands to callers, with optional grouping by Namespace or Type.
  - **Go to Source**: Click method names to open source from **Time Order**, **Aggregated**, and **Bottom-Up** when symbols are available.
  - **Analysis Alignment**: Analysis now uses the same bottom-up table model for consistent caller attribution.
  - **🎨 Category Coloring**: The Name column is colored by event category using the active timeline theme - a color chip by default, or a full background tint + colored text when enabled via **Settings → Apex Log Analyzer → colorize Call Tree category names**. ([#734])
- 📄 **Raw Log Navigation**: Seamless navigation between raw log files and the log analysis. ([#204])
  - **Show in Raw Log**: Right-click timeline or call tree frames → "Show in Log File" to jump to the corresponding line.
  - **Show in Log Analysis**: Click the hover link on raw log lines to navigate back to the log analysis.
  - **Code Folding**: Collapse/expand matching start/end events (METHOD_ENTRY/EXIT, CODE_UNIT, DML, SOQL, etc.).
  - **Outline, Breadcrumbs & Sticky Scroll**: Outline view, breadcrumbs, and sticky scroll in the editor.
  - **Line Decorations**: Duration appears as ghost text at the end of the cursor line (e.g., `1.23s (self: 45ms)`).
  - **Hover Details**: Hover near the ghost text to see SOQL/DML counts, row counts, and exception info.
  - **Total Duration**: First line shows total log execution time.
  - **Syntax Highlighting**: Apex debug log files are automatically recognized and syntax highlighted for improved readability.
- 🏷️ **Group by Caller Namespace**: New grouping option across the Analysis, Bottom-Up, and DML views. Groups rows by the namespace of their **direct caller** (the immediate parent code unit), making it easy to see cross-package activity. ([#604])
- 🎨 **SOQL Syntax Highlighting & Pretty-Printing**: SOQL queries are now syntax-highlighted and pretty-printed wherever they appear - Database view, Call Tree, Timeline tooltips, and call-stack rows. Keywords, functions, strings, numbers, and bind variables are themed. ([#605])

### Changed

- 🎯 **Call Tree Go To**: Go-to links in call tree now navigate to method definition instead of where method was called from. ([#632] [#200])
- 🔍 **Search Navigation**: `Shift+Enter` navigates to the previous search result; hold `Enter` to continuously navigate.
- ⚡ **Search Performance**: Up to 10x faster search on large logs. ([#627])
- ⚡ **Log Parsing**: Improved performance. ([#552])
- ✨ **Duration Formatting**: Human-readable duration formatting in tooltips (30000 ms -> 30s and 0.01 ms -> 10 µs). ([#671])
- 🎯 **Number Precision**: Total and Self Time column precision changed to 2 decimal places for improved readability. ([#671])
- 🎨 **Navigation Bar**: Redesigned to better match VS Code’s look and feel. ([#694])

## [1.18.1] - 2025-07-09

### Fixed

- Remove assests from the published extension

## [1.18.0] - 2025-07-09

### Added

- **📊 Grouped Row Totals**: Column totals are now displayed inside their respective groups instead of a separate row ([#583]).
- **🔼🔽 Grouped Row Sorting**: You can now sort grouped rows by clicking on the column headers ([#592]).
  - To sort a group by the number of items within the group click the Group Name column until the third sort state is shown.
- **🔢 New Call Tree Columns**: The Rows column is replaced with the DML Rows and SOQL Rows columns ([#93]).
- **⏱️ New Timeline Tooltip**: The tooltip is much easier to read a glance([#308]).
- **⏱️ New Timeline Tooltip values**: The Rows count in the Timeline tooltip is now split into DML Rows and SOQL Rows ([#93]).
- **📋💾 Table Actions**: Added options to Copy to Clipboard and Export to CSV directly from the table action buttons above the Analysis and Database tables ([#589]).

### Changed

- **✂️ Copy Text in Views**: You can now highlight and copy text from the Call Tree, Analysis, and Database views without the text clearing immediately after highlighting ([#504]).
- **💎 Improved HiDPI Rendering**: Sharpened rendering for the timeline on HiDPI displays ([#588]).
- **🔍 Call Tree Search**: Search in the Call Tree now only includes the visible filtered rows ([#539]).
- **📈 Call Tree Governor Limits:** The Call Tree now displays formatted governor limits for `CUMULATIVE_LIMIT_USAGE` events by default, as well as SOQL, SOSL, DML, and Method profiling events ([#309]).
- **📖 [Documentation site](https://certinia.github.io/debug-log-analyzer) updates** ([#616]).
- **🎨 Table Dropdown Styling:**: The style of grid dropdowns matches VS Code better ([#619]).

### Fixed

- **Call Tree Performance**: Fixed a performance regression affecting Call Tree rendering ([#581]).
- **Call Tree Positioning**: Fixed the Call Tree position was not maintained quite right when some filter were applied. ([#581]).
- **Database Call Stack Display**: Fixed issue where the Call Stack items were displayed horizontally instead of vertically ([#582]).
- **Analysis View Stability**: Fixed issue where the Analysis view sometimes disappeared when scrolling down. Apologies for the inconvenience! ([#590]).

## [1.16.1] - 2024-12-03

### Fixed

- Fixed search being triggered by and hijacking the "Find in Files" keybinding (CMD / CTRL + SHIFT + f) ([#537][#537]).
- Analysis: Total Time showing a higher value than it should ([#526][#526]).
- Analysis, Call Tree and Database search results not being consistent ([#536][#536]).

## [1.16.0] - 2024-07-23

### Added

- 🔍 Search the Log Analyzer: Timeline, Call Tree, Analysis and Database views all searchable ([#488][#488]).
- 🛠️ Call Tree filter by event type: filter down to specific event types e.g `EXCEPTION_THROWN` ([#382][#382]).
- ⬆️ Go To Call Tree button from the issue list ([#481][#481]).
- 📊 More ways to open the log analysis ([#506][#506]).
  - From the button on the editor title menu.
  - From the tab context menu (right clicking the editor tab).
- 📖 Brand new [documentation site](https://certinia.github.io/debug-log-analyzer) ([#65][#65]).

### Changed

- ⚡ Call Tree performance improvements: All operations should be 3X faster (including expanding, filtering and scrolling) ([#500][#500]).
- 🧊 Call Tree keeps focus on the visible rows after filtering / expanding([#481][#481]).
- ⬆️ Go to the Call Tree from the Timeline errors ([#481][#481]).
- ⚡ Faster Extension startup time: roughly 12 times faster and starts up time is less than 10ms.

## [1.14.1] - 2024-03-01

### Fixed

- `Log: Retrieve Apex Log And Show Analysis` not working ([#490][#490]).

## [1.14.0] - 2024-02-12

### Added

- View, Filter and Group by namespace on the Call Tree, Analysis + Database views ([#299][#299]).
  - View and Filter by namespace on the Call Tree, Analysis and Database views.
  - Group by namespace on the Analysis and Database views.

### Changed

- Apex Log Parsing is up to 3X faster ([#475][#475]).
- Go to file multiple workspace handling simplified ([#202][#202]).
  - Go to file from Call Tree will only ask you to select a workspace if more than one matching file is found in multiple workspaces, instead of everytime.

## [1.12.1] - 2023-12-11

### Fixed

- Unable to Save file when exporting CSV from Analysis or Database ([#461][#461]).

## [1.12.0] - 2023-12-05

### Added

- Debug Only Call Tree filtering ([#86][#86]).
  - Filters the Call Tree to show only debug statements with the context of the Call Stack.
- Percent value (of the total log time) in the self and total columns. Visually represent the percentage via a percent bar as well as a value e.g 100 (50%) ([#311][#311]).
  - This is show for both the Call Tree and Analysis.
- Show Log Parsing issues via notification bell ([#209][#209]).
  - Shows unsupported log event names + invalid log lines.
- Open Apex Log Analyzer from a dirty vscode editor ([#213][#213]).
  - Supports opening Apex Log Analyzer when a log is dragged and dropped into Salesforce Code Builder.
  - It allows for a log analysis to be shown when a file is deleted on local disk or a log is copy and pasted into an editor window without saving.

### Changed

- Show time taken for more events within the `Workflow:ApprovalProcessActions` Code Unit ([#336][#336]).
  - Estimates the time taken for some events without an exit event within `Workflow:ApprovalProcessActions` Code Unit e.g `WF_APPROVAl` + `WF_EMAIL_SENT`.
- Make dragging more obvious on the Timeline by showing different cursors ([#423][#423]).
  - Show the pointer cursor by default when hovering the Timeline.
  - Show the grabbing cursor when the mouse is pressed down on the Timeline, to indicate drag is now possible.
  - Show the default cursor when hovering a Timeline event.
- Timeline event marker clarity improvements ([#115][#115]).
  - Skipped-Lines and Max-Size-reached marker color from green to blue. Green normal mean things are ok, blue better represents information.
  - Added faint grey lines between the event markers to separates them. This helps when two error are next to each other.

## [1.10.4] - 2023-11-22

### Fixed

- Log Analysis not displaying if user path contained whitespace ([#447][#447]).

## [1.10.3] - 2023-11-07

### Fixed

- Call Tree Show Details not showing and hiding correctly ([#433][#433]).
- Infinite loading screen if file can not be found ([#435][#435]).
- Many cases of UI jumping in the Database view when rows and groups are clicked ([#434][#434]).

## [1.10.1] - 2023-10-26

### Fixed

- Call Tree not showing `USER_DEBUG` content ([#429][#429]).

## [1.10.0] - 2023-10-19

### Added

- Redesigned Navigation Bar ([#249][#249]).
  - Help moved to icon in top right.
  - Tabs now look and feel like vscode tabs.
  - Log title redesigned for a more modern feel.
  - Log Duration + Log Size now displayed as badges.
  - Log issues show in a separate dialog when the issues count tag is clicked on the navigation bar.
- Database View tweaks ([#279][#279]).
  - Show full SOQL/ DML text instead of truncating.
  - Show the detail panel by default, including call stack and SOQL issues.
- Database, Call Tree and Analysis View ([#279][#279]).
  - New sort icon (up and down arrow) when a column is in an unsorted state.
- Analysis View ([#279][#279]).
  - Show full event text instead of truncating.
- Show skeleton loading UIs / UI Outlines when waiting for the log to be processed e.g when running `Log: Retrieve Apex Log And Show Analysis` and `Log: Show Apex Log Analysis` ([#252][#252]).
  - This could be waiting for the log to download from the org or to be parsed and processed.
- What's new notification to open the change log on upgrades ([#210][#210]).
- Show the Certinia logo next to the currently opened Log Analyzer tab and next to the file name on the file list in the quick open menu ([#250][#250]).
- The Log Analyzer will be published as a pre-release extension weekly ([#300][#300]).
  - Click `Switch to Pre-Release Version` on the banner to get bleeding edge changes and help us to resolve bugs before the stable release.

### Changed

- Hyperlink styling to align with VSCode ([#248][#248]).

### Fixed

- `Export to CSV` not working when a log was opened in a new VSCode window and not associated to a workspace ([#363][#363]).

## [1.8.0] - 2023-10-19

Skipped due to adopting odd numbering for pre releases and even number for releases.

## [1.7.1] - 2023-08-10

### Fixed

- `Log: Show Apex Log Analysis` code lense not showing until another command is used first ([#340][#340]).
- Go to Call Tree from SOQL detail Call Stack on the Database View ([#346][#346]).

## [1.7.0] - 2023-08-04

### Added

- Call tree: Redesigned view ([#297][#297]).
  - All columns are sortable ascending or descending by clicking the header.
  - Child rows will be sorted within their parent.
  - The name column has 3 states call order, ascending or descending.
  - Columns for DML Count, SOQL Count, Throws Count, Rows Count, Total Time and Self Time.
  - Range filtering with min and max values for the Total Time and Self Time columns.
  - Keyboard navigation to move between selected rows. Use the up and down arrows for up and down and left and right to collapse or expand the tree.
  - Virtualised rows means much better performance.
- Analysis: Redesigned view ([#294][#294]).
  - All columns are sortable ascending or descending by clicking the header.
  - Columns to show Event Type, Aggregated Total Time and Aggregated Self Time.
  - Virtualised row rendered to greatly improve performance.
  - Group by Event Type to show aggregated totals for each type e.g See the Total Time for all `METHOD_ENTRY` events.
  - Keyboard navigation to move between selected rows. Use the up and down arrows for up and down.
- Analysis: Export data ([#25][#25]).
  - Copy data to clipboard directly from Analysis grid by focusing on the grid and using `ctrl + c` or `cmd + c`.
  - Export to CSV file using the `Export to CSV` action in the grid header menu.
- Database: Export data ([#25][#25]).
  - Copy data to clipboard directly from either the DML or SOQL grid by focusing on the grid and using `ctrl + c` or `cmd + c`.
  - Export to CSV file using the `Export to CSV` action in the grid header menu.
- Database: keyboard navigation ([#294][#294]).
  - Keyboard navigation to move between selected rows. Use the up and down arrows for up and down. Left and right arrows will hide / show the detail panel.

### Changed

- Increase the supported log size for the go to log hyperlink to larger than 50MB ([#254][#254]).
- Renamed `Log: Load Apex Log For Analysis` to `Log: Retrieve Apex Log And Show Analysis` ([#288][#288]).
- Improve performance of `Log: Retrieve Apex Log And Show Analysis` ([#255][#255]).
- Update minimum supported vscode version to v1.74.0 ([#280][#280]).
- Support for more undocumented log events such as `NBA_*`, `ORG_CACHE_*`, `SESSION_CACHE_*`, `FUNCTION_INVOCATION_*` and more ([#246][#246]).

### Fixed

- `ENTERING_MANAGED_PKG` events would wrongly have other events rollup into them ([#320][#320]).
  - Note: This now means some events will no longer be rolled up into `ENTERING_MANAGED_PKG`.
  - e.g `SOQL_BEGIN` will be between two `ENTERING_MANAGED_PKG` events instead of nested inside one.
- Database page scrolls up when a grouped row neat bottom of grid is clicked ([#312][#312]).

## [1.6.0] - 2023-05-19

### Added

- Redesigned Database tab ([#219][#219]).
  - All columns are sortable ascending /descending by clicking the header.
  - Added columns DML/ SOQL, Row Count, Total Time.
  - Added specific columns for SOQL Selectivity + Aggregations.
  - Added detail panel which is shown by clicking a row which shows the call stack for the specific DML / SOQL, clicking a link will go to the main call tree tab.
  - The detail panel also shows a list of potential SOQL performance issues.
  - Totals shown at the bottom of each column.
  - SOQL/ DML is grouped by name by default, grouping can be removed to show the SOQL/ DML as a flat list.
- `Log: Show Apex Log Analysis` code lens to the top of the currently open log file ([#199][#199]).
  - This is a faster way to open the analysis.
- Support for more file types when opening the analysis ([#199][#199]).
  - The analysis can now be shown for any `.log` or `.txt` file that starts with the Apex debug log header.
  - e.g `57.0 APEX_CODE,FINE;APEX_PROFILING,FINE;CALLOUT,NONE;DB,FINEST;NBA,INFO;SYSTEM,DEBUG;VALIDATION,INFO;VISUALFORCE,FINE;WAVE,INFO;WORKFLOW,INFO`
- The row count to the timeline tooltip for events which have one e.g `SOQL_EXECUTE_BEGIN`, `DML_BEGIN`, `SOSL_EXECUTE_BEGIN` ([#129][#129]).
- Call Tree - Breadcrumbs shown at the top when clicking a row ([#142][#142]).
- Call Tree - displaying variable value as well as variable names for `VARIABLE_ASSIGNMENT` events ([#235][#235]).
- Call Tree - pretty formatting of JSON in `VARIABLE_ASSIGNMENT` events ([#235][#235]).

### Changed

- Goto code from click to CMD/CTRL and click. Breadcrumbs are shown on click instead ([#142][#142]).
- End time of events that start before `MAXIMUM DEBUG LOG SIZE REACHED` but have no matching end event, will now have their duration end before the `MAXIMUM DEBUG LOG SIZE REACHED` instead of extending to the very end of the log ([#264][#264]).
  - This provides more accurate durations overall because we can not know what occurred during the `MAXIMUM DEBUG LOG SIZE REACHED` gap.

### Fixed

- Timeline not showing events if the event occurs outside the `EXECUTION_STARTED` + `EXECUTION_FINISHED` events ([#180][#180]).
- Timeline incorrectly showing some `VF_APEX_CALL_START` events when dealing with ApexPage messages ([#212][#212]).
- Timeline tooltip not shown when zooming ([#242][#242]).
- Font sizes not correctly scaling in some places ([#238][#238]).

## [1.5.2] - 2022-11-08

### Fixed

- Spaces not supported in output directory path when running `Log: Load Apex Log For Analysis` command ([#187][#187]).
- Fixes `ENTERING_MANAGED_PKG` events not being displayed on timeline ([#188][#188]).

## [1.5.1] - 2022-10-04

### Fixed

- Fixes custom timeline event colors not being used from vscode preferences ([#163][#163]).

## [1.5.0] - 2022-08-08

### Added

- Call Tree filtering to hide nodes where total duration is less than a given time ([#112][#112]).
- An `EXCEPTION_THROWN` marker (T) to supplement the`DML_BEGIN` (D) and `SOQL_EXECUTE_BEGIN` (S) markers on parent nodes ([#135][#135]).
- Some missing line types: `DUPLICATE_DETECTION_BEGIN`, `DUPLICATE_DETECTION_END` and `DUPLICATE_DETECTION_RULE_INVOCATION` ([#139][#139]).
- Salesforce Code Builder Support ([#23][#23]).
  - Apex Log Analyzer to be published to the Open VSX Registry as well as the VSCode Marketplace.

### Changed

- Rounded the log size on the `Log: Load Apex Log For Analysis` command results to 2DP ([#91][#91]).
- Improved log parsing to tolerate false exits ([#88][#88]).
  - Checks for false exits before un-winding the call stack, by checking down the stack to see if the EXIT matches something already on the stack.
- Greatly reduced CPU usage when Timeline is open but no changes are occurring ([#90][#90]).
- Improved performance getting log file from an org when using the `Log: Load Apex Log For Analysis` command ([#123][#123]).
- More easily differentiate between "Flows" and "Process Builders" in the timeline and call tree ([#114][#114]).
- Counts on Call Tree for Throw (T), DML (D) & SOQL (S) markers, which shows how many of each statement type are descendants of a node ([#135][#135]).

### Fixed

- Some detail lines not being shown on Call Tree ([#130][#130]).
- Tooltip not hiding when moving to a part of timeline where the tooltip should not be shown ([#131][#131]).
- Timeline background shown as black in some browsers ([#137][#137]).
- The TRUNCATED marker (for methods which were not complete at the end of the log) not being shown ([#135][#135]).
- The hide checkboxes not always un-hiding ([#135][#135]).
- Some NullPointers ([#135][#135]).

## [1.4.2] - 2022-03-14

### Fixed

- Timeline content disappearing when switching tabs + resizing ([#99][#99]).
- Timeline flickering/resizing when tooltip moved to bottom right ([#87][#87]).
- Timeline not displaying `VF_APEX_CALL_START` log events ([#97][#97]).
- Incorrect Total Time on status bar and analysis tab ([#95][#95]).
  - Now uses the timestamp of the last `EXECUTION_FINISHED` event to determine total time.
  - If there are no `EXECUTION_FINISHED` events the last event with a timestamp is used.
- Log parsing not handling both CRLF and LF line endings ([#108][#108]).

## [1.4.1] - 2022-01-06

### Changed

- Reduced extension size.

### Fixed

- Corrected README.md / CHANGELOG.md.

## [1.4.0] - 2022-01-06

### Added

- Database tab shows the methods each SOQL or DML statement was made from ([#11][#11]).
  - The method name can be clicked to navigate to it in the call tree.
- Timeline shows a tooltip for log events ([#52][#52]).
  - Shown when hovering the red (errors), blue (unexpected-end) and green (skipped-lines) sections on the timeline.
- Zoom on timeline ([#33][#33]).
  - zoom to an accuracy of 0.001ms, time markers are shown with a ms time value and white line e.g 9600.001 ms.
  - scroll up and down on the mouse to zoom in and out.
  - zoom is based on position of mouse pointer, ensuring that position is kept on screen when zoomed in or out.
  - scroll left and right on the mouse to move the time line left are right, when zoomed.
  - click the mouse down and drag to move the timeline around both in the x and y direction, when zoomed.
- Specify custom timeline event colors in vscode preferences ([#66][#66]).
- Support for all [known log event types](https://developer.salesforce.com/docs/atlas.en-us.apexcode.meta/apexcode/apex_debugging_system_log_console.htm) ([#81][#81]).
  - Includes events for `Database`, `Workflow`, `NBA`, `Validation`, `Callout`, `Apex Code`, `Apex Profiling`, `Visualforce` and `System` categories.

### Changed

- Convert from scala to typescript ([#22][#22] [#34][#34]).
- Load log shows loading feedback whilst waiting for logs to be retrieved ([#18][#18]).
- Open an empty log view whilst waiting for selected log to be downloaded, parsed and rendered ([#18][#18]).
- Log will be loaded from disk if previously downloaded ([#18][#18]).
- Renamed the `Log: Show Log Analysis` command to `Log: Show Apex Log Analysis` ([#48][#48]).
  - For consistency with the `Log: Load Apex Log For Analysis` command.
- Block text on call tree displayed on new lines rather than one line separated by a | character ([#50][#50]).
- Call tree shows text for all log lines and not just time taken ([#42][#42]).
- Faster log loading due to a change in how the JavaScript is loaded on the page ([#11][#11]).
- Faster log parsing and timeline rendering ([#63][#63]).
- Scroll on the Call Tree to allow scrolling content to top of screen instead of only the bottom ([#73][#73]).
- `FLOW_START_INTERVIEWS` log lines on the Call Tree and timeline will show either the Process Builder or Flow name after the chunk number ([#68][#68]).

### Fixed

- Hide details, hide system calls and hide formulas on the call tree to work again ([#45][#45]).

### Removed

- Timeline Shrink-to-fit checkbox was replaced with zoom feature ([#33][#33]).

## [1.3.5] - 2020-12-14

- Fix issue #7 Command 'lana.showLogFile' not found.
- Fix issue #3 Cannot read property 'path' of undefined.

## [1.3.4] - 2020-12-11

- Fix issue #4 with Windows paths.

## [1.3.3] - 2020-12-10

- Synchronise versions.

## [1.3.2] - 2020-12-09

- Details for Visual Studio Code Marketplace listing.
- Improvements to READMEs.

## [1.3.1] - 2020-12-09

- Small changes to command labels.
- Improvements to READMEs.

## [1.3] - 2020-12-08

- When opening a source file, open at correct line.
- Misc Visual tweaks.
- Add explorer menu item.
- Provide more information when selecting log to download.

<!-- 1.24.1 -->

[#752]: https://github.com/certinia/debug-log-analyzer/issues/752

<!-- 1.24.0 -->

[#1269]: https://github.com/certinia/debug-log-analyzer/issues/1269
[#1231]: https://github.com/certinia/debug-log-analyzer/issues/1231
[#1225]: https://github.com/certinia/debug-log-analyzer/issues/1225
[#1237]: https://github.com/certinia/debug-log-analyzer/issues/1237
[#1244]: https://github.com/certinia/debug-log-analyzer/issues/1244
[#1229]: https://github.com/certinia/debug-log-analyzer/issues/1229
[#1234]: https://github.com/certinia/debug-log-analyzer/issues/1234
[#1169]: https://github.com/certinia/debug-log-analyzer/issues/1169
[#986]: https://github.com/certinia/debug-log-analyzer/issues/986
[#1110]: https://github.com/certinia/debug-log-analyzer/issues/1110
[#917]: https://github.com/certinia/debug-log-analyzer/issues/917
[#875]: https://github.com/certinia/debug-log-analyzer/issues/875
[#594]: https://github.com/certinia/debug-log-analyzer/issues/594
[#530]: https://github.com/certinia/debug-log-analyzer/issues/530
[#259]: https://github.com/certinia/debug-log-analyzer/issues/259
[#1204]: https://github.com/certinia/debug-log-analyzer/issues/1204
[#1209]: https://github.com/certinia/debug-log-analyzer/issues/1209
[#1211]: https://github.com/certinia/debug-log-analyzer/issues/1211

<!-- 1.22.0 -->

[#873]: https://github.com/certinia/debug-log-analyzer/issues/873
[#871]: https://github.com/certinia/debug-log-analyzer/issues/871
[#834]: https://github.com/certinia/debug-log-analyzer/issues/834
[#576]: https://github.com/certinia/debug-log-analyzer/issues/576
[#832]: https://github.com/certinia/debug-log-analyzer/issues/832
[#848]: https://github.com/certinia/debug-log-analyzer/issues/848
[#828]: https://github.com/certinia/debug-log-analyzer/issues/828
[#827]: https://github.com/certinia/debug-log-analyzer/issues/827
[#405]: https://github.com/certinia/debug-log-analyzer/issues/405
[#373]: https://github.com/certinia/debug-log-analyzer/issues/373
[#298]: https://github.com/certinia/debug-log-analyzer/issues/298
[#162]: https://github.com/certinia/debug-log-analyzer/issues/162
[#113]: https://github.com/certinia/debug-log-analyzer/issues/113
[#32]: https://github.com/certinia/debug-log-analyzer/issues/32

<!-- v1.20.1 -->

[#863]: https://github.com/certinia/debug-log-analyzer/issues/863

<!-- v1.20.0 -->

[#605]: https://github.com/certinia/debug-log-analyzer/issues/605
[#604]: https://github.com/certinia/debug-log-analyzer/issues/604
[#333]: https://github.com/certinia/debug-log-analyzer/issues/333
[#627]: https://github.com/certinia/debug-log-analyzer/issues/627
[#685]: https://github.com/certinia/debug-log-analyzer/issues/685
[#98]: https://github.com/certinia/debug-log-analyzer/issues/98
[#204]: https://github.com/certinia/debug-log-analyzer/issues/204
[#714]: https://github.com/certinia/debug-log-analyzer/issues/714
[#734]: https://github.com/certinia/debug-log-analyzer/issues/734
[#245]: https://github.com/certinia/debug-log-analyzer/issues/245
[#164]: https://github.com/certinia/debug-log-analyzer/issues/164
[#535]: https://github.com/certinia/debug-log-analyzer/issues/535
[#295]: https://github.com/certinia/debug-log-analyzer/issues/295
[#296]: https://github.com/certinia/debug-log-analyzer/issues/296
[#366]: https://github.com/certinia/debug-log-analyzer/issues/366
[#573]: https://github.com/certinia/debug-log-analyzer/issues/573
[#564]: https://github.com/certinia/debug-log-analyzer/issues/564
[#92]: https://github.com/certinia/debug-log-analyzer/issues/92
[#694]: https://github.com/certinia/debug-log-analyzer/issues/694
[#446]: https://github.com/certinia/debug-log-analyzer/issues/446
[#251]: https://github.com/certinia/debug-log-analyzer/issues/251
[#671]: https://github.com/certinia/debug-log-analyzer/issues/671
[#632]: https://github.com/certinia/debug-log-analyzer/issues/632
[#200]: https://github.com/certinia/debug-log-analyzer/issues/200
[#552]: https://github.com/certinia/debug-log-analyzer/issues/552

<!-- v1.18.0 -->

[#616]: https://github.com/certinia/debug-log-analyzer/issues/616
[#504]: https://github.com/certinia/debug-log-analyzer/issues/504
[#581]: https://github.com/certinia/debug-log-analyzer/issues/581
[#582]: https://github.com/certinia/debug-log-analyzer/issues/582
[#588]: https://github.com/certinia/debug-log-analyzer/issues/588
[#583]: https://github.com/certinia/debug-log-analyzer/issues/583
[#589]: https://github.com/certinia/debug-log-analyzer/issues/589
[#590]: https://github.com/certinia/debug-log-analyzer/issues/590
[#592]: https://github.com/certinia/debug-log-analyzer/issues/592
[#93]: https://github.com/certinia/debug-log-analyzer/issues/93
[#539]: https://github.com/certinia/debug-log-analyzer/issues/539
[#619]: https://github.com/certinia/debug-log-analyzer/issues/619
[#308]: https://github.com/certinia/debug-log-analyzer/issues/308
[#309]: https://github.com/certinia/debug-log-analyzer/issues/309

<!-- 1.16.1 -->

[#537]: https://github.com/certinia/debug-log-analyzer/issues/537
[#526]: https://github.com/certinia/debug-log-analyzer/issues/526
[#536]: https://github.com/certinia/debug-log-analyzer/issues/536

<!-- v1.16.0 -->

[#488]: https://github.com/certinia/debug-log-analyzer/issues/488
[#382]: https://github.com/certinia/debug-log-analyzer/issues/382
[#506]: https://github.com/certinia/debug-log-analyzer/issues/506
[#500]: https://github.com/certinia/debug-log-analyzer/issues/500
[#65]: https://github.com/certinia/debug-log-analyzer/issues/65
[#481]: https://github.com/certinia/debug-log-analyzer/issues/481

<!-- v1.14.1 -->

[#490]: https://github.com/certinia/debug-log-analyzer/issues/490

<!-- v1.14.0 -->

[#475]: https://github.com/certinia/debug-log-analyzer/issues/475
[#299]: https://github.com/certinia/debug-log-analyzer/issues/299
[#202]: https://github.com/certinia/debug-log-analyzer/issues/202

<!-- v1.12.1 -->

[#461]: https://github.com/certinia/debug-log-analyzer/issues/461

<!-- v1.12.0 -->

[#311]: https://github.com/certinia/debug-log-analyzer/issues/311
[#336]: https://github.com/certinia/debug-log-analyzer/issues/336
[#213]: https://github.com/certinia/debug-log-analyzer/issues/213
[#86]: https://github.com/certinia/debug-log-analyzer/issues/86
[#115]: https://github.com/certinia/debug-log-analyzer/issues/115
[#423]: https://github.com/certinia/debug-log-analyzer/issues/423
[#209]: https://github.com/certinia/debug-log-analyzer/issues/209

<!-- v1.10.4 -->

[#447]: https://github.com/certinia/debug-log-analyzer/issues/447

<!-- v1.10.2 -->

[#434]: https://github.com/certinia/debug-log-analyzer/issues/434
[#435]: https://github.com/certinia/debug-log-analyzer/issues/435
[#433]: https://github.com/certinia/debug-log-analyzer/issues/433

<!-- v1.10.1 -->

[#429]: https://github.com/certinia/debug-log-analyzer/issues/429

<!-- v1.10.0 -->

[#279]: https://github.com/certinia/debug-log-analyzer/issues/279
[#210]: https://github.com/certinia/debug-log-analyzer/issues/210
[#250]: https://github.com/certinia/debug-log-analyzer/issues/250
[#252]: https://github.com/certinia/debug-log-analyzer/issues/252
[#363]: https://github.com/certinia/debug-log-analyzer/issues/363
[#248]: https://github.com/certinia/debug-log-analyzer/issues/248
[#249]: https://github.com/certinia/debug-log-analyzer/issues/249
[#300]: https://github.com/certinia/debug-log-analyzer/issues/300

<!-- v1.7.1 -->

[#340]: https://github.com/certinia/debug-log-analyzer/issues/340
[#346]: https://github.com/certinia/debug-log-analyzer/issues/346

<!-- v1.7.0 -->

[#280]: https://github.com/certinia/debug-log-analyzer/issues/280
[#288]: https://github.com/certinia/debug-log-analyzer/issues/288
[#254]: https://github.com/certinia/debug-log-analyzer/issues/254
[#297]: https://github.com/certinia/debug-log-analyzer/issues/297
[#294]: https://github.com/certinia/debug-log-analyzer/issues/294
[#246]: https://github.com/certinia/debug-log-analyzer/issues/246
[#25]: https://github.com/certinia/debug-log-analyzer/issues/25
[#320]: https://github.com/certinia/debug-log-analyzer/issues/320
[#312]: https://github.com/certinia/debug-log-analyzer/issues/312
[#255]: https://github.com/certinia/debug-log-analyzer/issues/255

<!-- Older versions -->

[#11]: https://github.com/certinia/debug-log-analyzer/issues/11
[#18]: https://github.com/certinia/debug-log-analyzer/issues/18
[#22]: https://github.com/certinia/debug-log-analyzer/issues/22
[#33]: https://github.com/certinia/debug-log-analyzer/issues/33
[#34]: https://github.com/certinia/debug-log-analyzer/issues/34
[#42]: https://github.com/certinia/debug-log-analyzer/issues/42
[#45]: https://github.com/certinia/debug-log-analyzer/issues/45
[#48]: https://github.com/certinia/debug-log-analyzer/issues/48
[#50]: https://github.com/certinia/debug-log-analyzer/issues/50
[#52]: https://github.com/certinia/debug-log-analyzer/issues/52
[#63]: https://github.com/certinia/debug-log-analyzer/issues/63
[#66]: https://github.com/certinia/debug-log-analyzer/issues/66
[#68]: https://github.com/certinia/debug-log-analyzer/issues/68
[#73]: https://github.com/certinia/debug-log-analyzer/issues/73
[#81]: https://github.com/certinia/debug-log-analyzer/issues/81
[#87]: https://github.com/certinia/debug-log-analyzer/issues/87
[#95]: https://github.com/certinia/debug-log-analyzer/issues/95
[#97]: https://github.com/certinia/debug-log-analyzer/issues/97
[#99]: https://github.com/certinia/debug-log-analyzer/issues/99
[#108]: https://github.com/certinia/debug-log-analyzer/issues/108
[#91]: https://github.com/certinia/debug-log-analyzer/issues/91
[#88]: https://github.com/certinia/debug-log-analyzer/issues/88
[#90]: https://github.com/certinia/debug-log-analyzer/issues/90
[#112]: https://github.com/certinia/debug-log-analyzer/issues/112
[#123]: https://github.com/certinia/debug-log-analyzer/issues/123
[#114]: https://github.com/certinia/debug-log-analyzer/issues/114
[#130]: https://github.com/certinia/debug-log-analyzer/issues/130
[#131]: https://github.com/certinia/debug-log-analyzer/issues/131
[#137]: https://github.com/certinia/debug-log-analyzer/issues/137
[#135]: https://github.com/certinia/debug-log-analyzer/issues/135
[#139]: https://github.com/certinia/debug-log-analyzer/issues/139
[#23]: https://github.com/certinia/debug-log-analyzer/issues/23
[#142]: https://github.com/certinia/debug-log-analyzer/issues/142
[#163]: https://github.com/certinia/debug-log-analyzer/issues/163
[#180]: https://github.com/certinia/debug-log-analyzer/issues/180
[#187]: https://github.com/certinia/debug-log-analyzer/issues/187
[#188]: https://github.com/certinia/debug-log-analyzer/issues/188
[#212]: https://github.com/certinia/debug-log-analyzer/issues/212
[#199]: https://github.com/certinia/debug-log-analyzer/issues/199
[#219]: https://github.com/certinia/debug-log-analyzer/issues/219
[#129]: https://github.com/certinia/debug-log-analyzer/issues/129
[#238]: https://github.com/certinia/debug-log-analyzer/issues/238
[#242]: https://github.com/certinia/debug-log-analyzer/issues/242
[#235]: https://github.com/certinia/debug-log-analyzer/issues/235
[#264]: https://github.com/certinia/debug-log-analyzer/issues/264
