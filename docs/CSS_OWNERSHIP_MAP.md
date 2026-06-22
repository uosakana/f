# CSS Ownership Map

Date: 2026-06-21
Repository: `uosakana/f`
Branch audited: `feature/fit-robust-sweep`
Scope: audit only. No CSS, JS, or HTML was changed for this document.

## Purpose

The frontend visuals are currently close to the accepted baseline, but the CSS
architecture still carries maintenance debt. Several late-stage files are not
throwaway overrides. They contain the actual accepted visual state for key pages.
Past cleanup attempts caused regressions when these final layers were deleted or
trimmed mechanically.

This document maps the current ownership boundaries so future cleanup can be
migration-based rather than deletion-based.

## Current CSS Architecture Overview

The stylesheet manifest is `app/static/styles.css`. Its import order defines the
cascade contract.

### Base Layer

Base files establish tokens, page shells, original page layout, basic form and
chart styling, and first-pass component styles.

Current base files:

- `01-theme-base.css`: tokens, root variables, baseline UI colors.
- `02-home-entry.css`: original home entry surface.
- `03-home-motion.css`: home motion/mega-menu/hero motion details.
- `04-workbench-shell.css`: general workbench shell and shared app layout.
- `05-data-picker.css`: original Select Data/data grid styles.
- `06-txt-import.css`: original TXT import layout and block styles.
- `07-review-manual-save.css`: original shared Review/Manual/Save styles.
- `08-results-charts.css`: chart and plotting primitives.
- `09-records-assistant.css`: record and assistant surfaces.
- `10-responsive-layout.css`: broad responsive layout rules.

### Mid Pass Layer

Mid pass files were created during iterative UI design. They polish multiple
pages at once and therefore contain cross-page selectors. They are useful but
not clean ownership boundaries.

Current mid pass files:

- `11-import-run-review-refresh.css`: TXT, Select Data, Run, Review, Manual
  refresh rules.
- `12-unified-flow-design-pass.css`: shared flow design, home, run, review, and
  early save surface rules.
- `13-home-data-run-review-passes.css`: historical mixed layer for Home, Select
  Data, TXT, Run, Review, and Save. This is a high-risk mixed file and should be
  split over time, but it must not be cleared directly.
- `14-data-txt-run-polish-passes.css`: Select Data, TXT, and Run polish.
- `15-review-candidate-stack.css`: Review candidate stack and candidate card
  behavior.
- `16-txt-manual-review-loading.css`: TXT, Manual, Review, and loading polish.
- `17-run-loading-ui-infra.css`: Run/loading UI, shared tabs, and data/TXT range
  controls.

### Final Owner Layer

Final owner files load last and currently define the accepted visual state for
several pages. Their high selector count and `!important` usage are symptoms of
late stabilization, not proof that they are unused.

Current final owner files:

- `18-txt-home-shared-final.css`: TXT/shared tabs and some home/shared final
  behavior. This is the current fact source for TXT/shared tab styling.
- `19-save-page-final.css`: Save/Accept final surface. This is the current fact
  source for Save and must not be large-deleted.
- `20-manual-page-final.css`: Manual final page. This is the current fact source
  for Manual.
- `21-review-page-final.css`: Review final page. This is the current fact source
  for Review.

### Why Final Layers Cannot Be Directly Deleted

The final layers are not equivalent to commented-out code. They are active
cascade owners that suppress older, visually rejected states. Removing them can
reveal earlier designs: black frames, old square device stack states, missing
right panels, stacked review layout, lost transition effects, and obsolete button
styles.

Do not judge these files by line count or `!important` count alone. The proper
cleanup method is to migrate accepted rules into clearer owners, verify the page,
and only then remove the migrated duplicate rules.

## Current Risk Snapshot

Approximate audit metrics from the current workspace:

| File | Approx lines | `!important` count | Notes |
| --- | ---: | ---: | --- |
| `19-save-page-final.css` | 2621 | 150 | Highest risk. Save final fact source. |
| `13-home-data-run-review-passes.css` | 2290 | 26 | Mixed historical layer across many pages. |
| `16-txt-manual-review-loading.css` | 1937 | 9 | Mixed TXT/Manual/Review/loading layer. |
| `15-review-candidate-stack.css` | 1268 | 7 | Review candidate stack owner. |
| `12-unified-flow-design-pass.css` | 1361 | 6 | Broad shared flow pass. |
| `18-txt-home-shared-final.css` | 807 | 106 | TXT/shared final owner. |
| `20-manual-page-final.css` | 547 | 83 | Manual final owner. |
| `21-review-page-final.css` | 325 | 6 | Review final owner. |
| `17-run-loading-ui-infra.css` | 856 | 75 | Run/loading and shared tab infrastructure. |

## Page Ownership Map

### Home

Primary CSS owner files:

- `02-home-entry.css`
- `03-home-motion.css`
- `18-txt-home-shared-final.css` for shared final home/tab details

Historical pass files still affecting Home:

- `12-unified-flow-design-pass.css`
- `13-home-data-run-review-passes.css`
- `14-data-txt-run-polish-passes.css` in small shared/button cases

High-risk shared selectors:

- `.home-*`
- `.home-mega-*`
- `.mega-*`
- `.motion-tabs`
- `.flow-nav-button`
- `.primary-pill`
- shared aura/background selectors

Selector categories not to delete casually:

- Hero aura/background rules.
- Mega menu hover/follow/trail rules.
- Get-start/radial import button states.
- Home typography rules that also tune expanded mega content.

Future migration candidates:

- Move final mega menu content rules from mixed pass files into
  `03-home-motion.css` or a future single Home owner.
- Move any remaining home-specific rules out of `13-home-data-run-review-passes.css`.
- Keep shared tab primitives separate from home-only content styles.

### Select Data

Primary CSS owner files:

- `05-data-picker.css`
- `14-data-txt-run-polish-passes.css`
- `18-txt-home-shared-final.css` for shared tabs/range controls that are reused
  with TXT

Historical pass files still affecting Select Data:

- `11-import-run-review-refresh.css`
- `12-unified-flow-design-pass.css`
- `13-home-data-run-review-passes.css`
- `17-run-loading-ui-infra.css`
- `10-responsive-layout.css`

High-risk shared selectors:

- `#dataPickerOverlay`
- `.data-picker-overlay`
- `.data-picker-dialog`
- `.data-picker-actions`
- `.data-range-tabs`
- `.data-grid-table`
- `.data-grid-scroll`
- `.selection-readout`
- `.compact-field`

Selector categories not to delete casually:

- Workbook grid sticky header/body alignment.
- Current-selection cell states.
- Core/Full range tab indicator styles.
- Use Selection button glow/hover state.
- Preview chart grid and canvas sizing.
- Header/back/home positioning rules shared with TXT.

Future migration candidates:

- Move confirmed Select Data-only rules from `11`, `13`, `14`, and `17` into
  `05-data-picker.css`.
- Keep shared Core/Full tab primitives in a shared owner only if TXT uses the
  exact same interaction.
- After migration, delete only the old selector blocks that were copied and
  visually verified.

### TXT Import / TXT Data

Primary CSS owner files:

- `06-txt-import.css`
- `18-txt-home-shared-final.css`
- `16-txt-manual-review-loading.css` for current TXT polish and loading context

Historical pass files still affecting TXT:

- `11-import-run-review-refresh.css`
- `13-home-data-run-review-passes.css`
- `14-data-txt-run-polish-passes.css`
- `17-run-loading-ui-infra.css`
- `10-responsive-layout.css`

High-risk shared selectors:

- `.txt-import-page`
- `.txt-import-header`
- `.txt-import-grid`
- `.txt-preview-panel`
- `.txt-preview-toolbar`
- `.txt-fit-range`
- `.txt-block-panel`
- `.txt-block-list`
- `.txt-block-row`
- `.txt-primary-action`
- shared `.segmented-control` and range-tab selectors

Selector categories not to delete casually:

- TXT block list virtualization/height limiting styles.
- Use Block and clear button alignment rules.
- Linear/log/log_abs tab styling.
- Core/Full tab styling shared with Select Data.
- Import notes readability rules.
- Preview canvas and chart font/grid rules.

Future migration candidates:

- Consolidate TXT-only layout rules into `06-txt-import.css`.
- Keep shared tab/range button rules in `18-txt-home-shared-final.css` only if
  both Select Data and TXT still share them.
- Move loading-specific TXT rules to `17-run-loading-ui-infra.css` or a future
  loading owner.

### Run Fit / Loading

Primary CSS owner files:

- `04-workbench-shell.css` for base flow page structure.
- `17-run-loading-ui-infra.css` for run/loading final infrastructure.
- `14-data-txt-run-polish-passes.css` for Run Fit polish.

Historical pass files still affecting Run:

- `11-import-run-review-refresh.css`
- `12-unified-flow-design-pass.css`
- `13-home-data-run-review-passes.css`
- `16-txt-manual-review-loading.css`

High-risk shared selectors:

- `#modelPage`
- `.run-*`
- `.run-mode-tabs`
- `.fit-launch-*`
- `.loading-*`
- `.flow-page`
- `.flow-enter`
- `.scramble-*`
- `.motion-tabs`

Selector categories not to delete casually:

- Fast/Super tab indicator and trail rules.
- Flow/loading background rules.
- Scramble text button rules.
- Check/start panel layout.
- Back/home positioning rules.

Future migration candidates:

- Move Run-only rules out of `13-home-data-run-review-passes.css` and
  `14-data-txt-run-polish-passes.css` into `17-run-loading-ui-infra.css` or a
  dedicated Run owner.
- Keep loading animation primitives separate from Run page layout.

### Review

Primary CSS owner files:

- `21-review-page-final.css`
- `15-review-candidate-stack.css`
- `08-results-charts.css` for chart primitives

Historical pass files still affecting Review:

- `07-review-manual-save.css`
- `11-import-run-review-refresh.css`
- `12-unified-flow-design-pass.css`
- `13-home-data-run-review-passes.css`
- `16-txt-manual-review-loading.css`
- `10-responsive-layout.css`

High-risk shared selectors:

- `#reviewPage`
- `.review-layout`
- `.review-grid`
- `.review-side`
- `.review-side-tabs`
- `.review-candidate-*`
- `.review-current-model`
- `.review-snapshot-*`
- `.review-overlay-toggle`
- chart canvas selectors shared with Manual

Selector categories not to delete casually:

- Two-column Review layout and chart alignment.
- Candidate mechanical stack/card animation rules.
- Candidate/context/decision tab rules.
- Current model label above chart.
- Decision button sizing and centering rules.
- Chart axis/font/grid rules shared with Manual.

Future migration candidates:

- Use Review as a cleanup pilot because `21-review-page-final.css` is relatively
  small and page-specific.
- Move final Review rules from mixed files into `21-review-page-final.css`, then
  remove verified duplicates from historical layers.
- Keep candidate stack in `15-review-candidate-stack.css` unless it is renamed as
  the Review candidate owner.

### Manual

Primary CSS owner files:

- `20-manual-page-final.css`
- `16-txt-manual-review-loading.css`
- `08-results-charts.css` for chart primitives

Historical pass files still affecting Manual:

- `07-review-manual-save.css`
- `11-import-run-review-refresh.css`
- `10-responsive-layout.css`

High-risk shared selectors:

- `#manualPage`
- `.manual-layout`
- `.manual-grid`
- `.manual-controls`
- `.manual-history-*`
- `.manual-param-*`
- `.manual-bottom-actions`
- `.flow-nav-button`
- shared chart canvas selectors

Selector categories not to delete casually:

- Manual chart sizing/alignment rules.
- Adjustment timeline/card rules.
- Star/favorite controls.
- Add, clear, and accept button sizing.
- Parameter input layout and width rules.

Future migration candidates:

- Manual is a good first cleanup pilot because it has narrower page scope than
  Save and fewer cross-page dependencies than TXT.
- Move accepted final rules from `16-txt-manual-review-loading.css` into
  `20-manual-page-final.css` one section at a time.
- Only delete old Manual rules after visual confirmation that the final page did
  not move.

### Save / Accept

Primary CSS owner files:

- `19-save-page-final.css`
- `07-review-manual-save.css` for original Save base behavior still referenced
  by final rules

Historical pass files still affecting Save:

- `12-unified-flow-design-pass.css`
- `13-home-data-run-review-passes.css`
- `07-review-manual-save.css`

High-risk shared selectors:

- `#savePage`
- `.save-page`
- `.save-glass`
- `.save-modal`
- `.save-modal-header`
- `.save-modal-body`
- `.save-modal-footer`
- `.device-card`
- `.device-stack`
- `.device-layer-*`
- `.add-modifier-btn`
- `.device-layer-editor`
- `.structure-check-field`
- `.save-custom-select-*`
- `.save-training-*`
- `.record-actions`
- `.flow-nav-button`

Selector categories not to delete casually:

- Save glass/floating modal surface.
- Direct visible device stack rules. These replaced an older click-to-open square
  version.
- Device layer color semantics and active/edit states.
- `+ modifier` interaction and editor positioning.
- Structure checked compact status.
- Normal/Reverse tab indicator and trail effect.
- Custom select and suggestion controls.
- Save button anchoring, validation shake, and required-field styling.
- Save success overlay behavior.

Future migration candidates:

- Save must be cleaned last. It has the largest active final owner and the
  highest regression cost.
- Before any cleanup, split a Save inventory into subsections: modal shell,
  navigation, device stack, editor, form fields, custom select, training context,
  footer/save button, validation, success overlay.
- Migrate one subsection at a time into a clearer Save owner. Do not bulk-delete
  `19-save-page-final.css`.
- After each subsection, run tests and do manual checks for normal/reverse,
  editing, modifier add, validation shake, and save/export.

## Special Warnings

### `19-save-page-final.css`

This file is the current Save page fact source. It is large and uses many
`!important` declarations because it restored the accepted visual state after
multiple prior passes. Do not directly large-delete it. Treat it as active
production CSS until each subsection has been migrated and verified.

### `18-txt-home-shared-final.css`

This file is the current fact source for TXT/shared tabs. It affects TXT, Select
Data shared controls, and some Home/shared final behavior. Do not delete it by
assuming it is only TXT or only Home.

### `20-manual-page-final.css`

This file is the Manual final owner. It is the safest final page owner to use as
a cleanup pilot, but it still depends on older Manual base rules.

### `21-review-page-final.css`

This file is the Review final owner. It is relatively small and page-specific,
but Review also depends on `15-review-candidate-stack.css` and older review
passes. Keep the candidate stack separate unless deliberately consolidating.

### `13-home-data-run-review-passes.css`

This is a historical mixed layer. It should be split eventually, but it must not
be cleared directly. It still contains active rules for Home, Select Data, TXT,
Run, Review, and some Save remnants.

## Migration-Based Cleanup Strategy

1. Process one page per cleanup iteration.
2. Freeze the current visual baseline before moving rules.
3. Identify the current final owner for that page.
4. Copy or move accepted final rules into the appropriate owner file.
5. Verify the page visually before deleting any old selector block.
6. Delete only selector blocks that were migrated and confirmed redundant.
7. Run frontend static tests after every cleanup iteration.
8. Run full tests when the cleanup touches JS hooks, export/save behavior, chart
   drawing, or record payloads.
9. Perform manual visual checks on the page being cleaned.
10. Avoid changing model, record, API, or data-import behavior during CSS cleanup.

Required verification after each cleanup iteration:

```powershell
python -m unittest discover -s tests -p test_frontend_static_integrity.py
python -m unittest discover -s tests
git diff --check
```

Manual visual checks should include:

- Page layout at normal and wide window sizes.
- Back/home button position.
- Primary action button position and hover/focus states.
- Tab indicator movement and hover trail.
- Chart font/grid appearance if the page has charts.
- Any page-specific interaction, such as candidate stack, device editor, or block
  selection.

## Recommended Cleanup Order

1. Create and maintain this ownership document.
2. Use Manual or Review as a small pilot.
   - Recommended first pilot: Manual.
   - Alternative first pilot: Review, if candidate stack is left untouched.
3. Clean TXT/shared tabs after the pilot because TXT shares controls with Select
   Data and has more cross-page dependencies.
4. Clean Select Data after shared tab behavior is stable.
5. Clean Run/loading after shared tab and flow button behavior is stable.
6. Clean Home only after mega menu and shared tab ownership is clarified.
7. Clean Save last.

Do not start with large-scale Save cleanup. It has the highest active ownership
weight and the strongest history of visual regression after deletion.

## Prohibited During CSS Cleanup

- Do not mechanically delete repeated selectors.
- Do not assume a selector is unused because it appears earlier in the cascade.
- Do not use `!important` count as an unused-code signal.
- Do not clear a mixed pass file all at once.
- Do not clean multiple pages in one iteration.
- Do not add a new rescue CSS layer to patch regressions.
- Do not combine CSS cleanup with model, fit, record, API, data import, ML, or
  export changes.
- Do not run formatters as part of cleanup unless the cleanup task is explicitly
  formatting-only.
- Do not delete final owner files before migrating and visually confirming their
  accepted rules.

## Recommended First Actual Cleanup Pilot

Manual is the recommended first practical cleanup pilot.

Reasons:

- `20-manual-page-final.css` is page-specific and smaller than Save.
- Manual has visible but bounded components: chart, parameter controls,
  adjustment timeline, star/favorite, add/clear, and accept.
- Manual shares chart language with Review, so the pilot can clarify chart owner
  boundaries without touching Save.
- Regression risk is meaningful but lower than Save/TXT.

Pilot boundary:

- Move only Manual-specific accepted rules from `16-txt-manual-review-loading.css`
  and `07-review-manual-save.css` into `20-manual-page-final.css`.
- Do not touch Review candidate stack, TXT tabs, Save device stack, model code, or
  record/export code.

## Most Dangerous CSS Files

Current highest-risk CSS files for cleanup are:

1. `app/static/styles/19-save-page-final.css`
   - Save page fact source, largest final owner, many active state rules.
2. `app/static/styles/13-home-data-run-review-passes.css`
   - Historical mixed layer affecting many pages.
3. `app/static/styles/18-txt-home-shared-final.css`
   - TXT/shared tab fact source with high override density.
4. `app/static/styles/16-txt-manual-review-loading.css`
   - Mixed TXT/Manual/Review/loading polish.
5. `app/static/styles/17-run-loading-ui-infra.css`
   - Run/loading and shared infrastructure with many override rules.

## Current Safe Statement

The current CSS should be treated as visually stable but structurally expensive.
Future cleanup should reduce ownership ambiguity without changing the accepted
visual baseline.