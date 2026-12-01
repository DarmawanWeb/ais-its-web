# Changelog

All notable changes to this project are documented in this file. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added (view-as)

- **View as an organization role (super admins).** "Lihat sebagai…" in the user menu, the
  command palette and the rows of the admin organization list opens a dialog: an organization
  (searchable) and one of its roles — org admin, fleet manager, viewer, and authority in
  organizations of kind authority; the viewer role is preselected, a preview changes real data.
  `POST /auth/view-as` (auth 0.2.2) returns a token with exactly that role in that organization:
  the sidebar, routes, actions, cached queries and realtime rooms follow it, and the page changes
  to the dashboard when the role may not open the current one. A persistent banner above the top
  bar ("Melihat sebagai Manajer armada · KSOP Batam") reminds that changes are real and exits
  (`POST /auth/view-as/exit`) back to the page where the view started; the user menu and the
  palette exit too. The organization switchers (top bar, profile) are hidden during a view
  (`409 VIEW_AS_ACTIVE`). A reload restores the view (the refresh keeps the view's token,
  `GET /me` reports `viewAs`); other tabs follow start and exit. Start and exit run under the
  cross-tab lock of refreshes.
- **Auth client 0.2.2.** Regenerated from the auth service's `openapi.json` (`ViewAsController_*`,
  `StartViewAsDto`, `ViewAsDto`, `ViewAsResponseDto`, `MeDto.viewAs`). The mock gateway's core
  answers view-as like the service (tokens with the viewed role and `act`, refreshes keep the view,
  `409 VIEW_AS_ACTIVE` on switch-org and a second start, `403 PLATFORM_ADMIN_REQUIRED` for a view's
  token, `422 ROLE_NOT_GRANTABLE`, the exit restores the previous organization) and `GET /me`
  reports `viewAs`; `e2e/view-as.spec.ts` views as each role.

### Added (vessels: ship registry tab)

- **“Registri” tab on the Vessels page** (`/vessels/registry`, `vessel:read`; tabs “Armada” and
  “Registri”, palette entry “Buka registri kapal”): the platform's global ship registry
  (fleet `GET /registry`, 161 000 legacy entries) paged by the server, with a debounced search
  (name, IMO, MMSI; best match first), type and flag filters from `GET /registry/facets`, MMSI
  present/absent and “data belum lengkap”, sort by name, built, GT and DWT, the live map's type
  colour, a completeness badge from `missingFields` and a link to the caller's fleet vessel
  (`fleetVesselMmsi`). Filters, sort and page live in the URL.
- **Registry entry page** (`/vessels/registry/:id`): particulars with the missing ones marked,
  photo, hand-edit history; “Lengkapi data” (`PATCH /registry/entries/:id`, `reference:write`)
  sends only changed fields, clears emptied ones, checks the IMO check digit and names and links
  the entry that already holds an MMSI or IMO number (`409`); photo upload, replace and delete
  (`reference:write`). “Jadikan armada” (`vessel:write`) opens the vessel form prefilled from
  the entry (`/vessels/new?registry=<id>`, MMSI asked for when the entry has none), or links to
  the fleet vessel the ship already is. Vessel writes refresh the registry's fleet links.
- Fleet client regenerated (registry list, facets, entries, photo); mock gateway routes for the
  registry browser and `e2e/fleet-registry.spec.ts`.

### Changed (live map vessels)

- **Vessels coloured by type.** Ship markers and dots take the colour of their type group from
  the fleet registry type (`vessel.typeCode` of `GET /ais/latest`; AIS positions carry no ship
  type): cargo green, tanker ochre, passenger blue, fishing chartreuse, tug & service teal,
  pleasure & other violet, unknown (no registry type) neutral slate. The colours
  (`VESSEL_TYPE_COLORS`, `@/shared/theme/tokens`) avoid the safety colours, stay apart for all
  pairs under protanopia/deuteranopia (OKLab ΔE ≥ 9.5) and have a dark outline for light
  basemaps. Safety stays on top: a flagged dot keeps its safety colour, rings are unchanged.
  The legend lists the groups and the hover card shows the group's colour. The registry's own
  codes (`bulk_carrier_279k_plus`, `roro_passenger`, …) now reach their type category instead of
  "unknown" (also in the type filter).
- **Slimmer, smaller ship marker.** The legacy 50 × 50 arrows gave way to a slim hull (about
  2.5 : 1) drawn into the icon atlas at three times its largest size, rotated by heading/COG.
  Its length follows the zoom (12 px at zoom 8.5 → 16 px at 12 → 22 px at 15 → 26 px from 17),
  rings and the selection halo follow it. The dashboard and vessel maps use the same marker.

### Removed

- **Batam AIS feed.** The pipeline no longer runs the Batam upstream (ais-pipeline 0.2.2): the
  live map's source filter offers the running feeds only (old `src=batam` links show all), the
  dashboard's rate card, chart and message hint drop the Batam feed, the ais-processor and
  ais-ingestor clients are regenerated (`bySource` without `batam`), the mock gateway's stats
  follow. Historical positions keep their `batam` source label. The Batam transhipment zone and
  the Batam map area are unchanged.

### Fixed

- **Global zones without the tile server.** The live map asks the zones TileJSON first and reads
  the global zones (the `mvp-pipeline` corridor included) from `GET /zones/geojson` when the
  gateway does not serve the Martin source: a 404 tile is an empty tile for MapLibre (no `error`
  event), so the fallback never started and the GeoJSON request asked for the organization's
  zones only.

### Changed (E2E suite on hosted runners)

- **One test per page.** The page sweeps (`a11y.spec.ts`: every sidebar page in both themes and
  at 390 px; `layout.spec.ts`: 1280 and 390 px; `csp.spec.ts`; the surveillance and zone pages of
  `surv-surveillance.spec.ts`) were single tests looping over 11–25 pages under one 3–4 min
  budget, and a retry repeated the whole loop. Each page (and width or theme) is now its own test
  with the same checks, so a slow runner can no longer run a sweep out of time and a retry
  repeats one page. The page list is `NAV` in `e2e/fixtures.ts` (also used by `roles.spec.ts`);
  each sweep has a test that the sidebar has exactly these entries, so a new entry is still
  covered automatically once it has its row. Sweep tests sign in through the API
  (`resetAndSignIn`, `openPage`) instead of the form, start from the mock's initial data and run
  in parallel mode (with the single worker that only lets a CI shard boundary fall between them).
- **axe without its overhead.** `axeViolations()` runs the same rules and reports the same
  violations, but serializes only the violations with their nodes (`resultTypes`) and runs
  `axe.run` in the page (`setLegacyMode`; the app has no cross-origin frames) instead of
  `runPartial` plus `finishRun` in an extra blank page per call. On /methodology (about 60 000
  elements) the default shipped 22 MB of partial results to that page and took 24 s instead of
  10 s; the methodology axe test took 46–49 s of its 60 s on 2 CPUs and now takes 27 s
  (`test.slow()`, as do the sweep tests of /methodology). Compared on 8 pages, including one
  with injected violations: identical violations, passes and incomplete rules.
- **CI-aware budgets.** The default test timeout is 60 s × `E2E_TIMEOUT_FACTOR` (2 on CI, 1
  elsewhere): on a slow hosted runner flows took up to 58 s of their 60 s. The role walkthrough
  scales the configured budget (×4) instead of a fixed 240 s.
- **Sharded CI job.** `ci.yml` runs `pnpm test:e2e --shard=N/4` in four jobs (`fail-fast: false`,
  each with its own build and mock gateway, 30 min limit, a failure-only
  `playwright-results-shard-N` artifact); the "E2E (Playwright, headless)" job reports the result
  of all shards as one status. On 2 CPUs (`taskset -c 0,1`) the shards took 3.9, 5.8, 4.5 and
  8.5 min, each run on its own (all 278 tests passed); the serial job took 35 min on a green
  hosted run and ran out of its 60 min on a slow one. Every test stayed under half of its budget
  on 2 CPUs (longest relative: the smoke flow, 26.5 s of 60 s).
- Downloads are awaited to completion (`download.failure()`) before a test navigates away or ends
  (`emis-cii`, `surv-surveillance`), so no download is in flight when its page or context closes.
- The flaky `admin-console` failure (a `Browser.setDownloadBehavior` protocol error, "Failed to
  find browser context") happened before the test's code ran, while Playwright was still creating
  its context: Chromium did not answer for the whole 60 s, and `setDownloadBehavior` (sent for
  every new context) failed once the timed-out worker tore the browser down. No download was
  involved: that browser had only run the a11y sweeps and the two alert-rules flows. The load
  the old sweeps put on a browser is gone (25 pages in one page object, one extra page and up to
  22 MB of axe partial results per axe call), and a retry now repeats one test in a fresh worker.

### Fixed (integration review, contracts 0.4.2)

- **Raised alerts in the UI language.** The inbox row, the detail drawer heading, the bell list,
  the critical and resolved toasts, the live announcement, the resolve confirmation, the map
  vessel panel, the vessel alert tab and the dashboard showed the detector's English `title` /
  `message` in the Indonesian UI. `alertText()` (`src/shared/domain-ui/alert-text.ts`) renders the
  raise from its `messageKey` / `messageParams` (`AlertDto`, `RealtimeAlert` ≥ 0.4.2, or `data`
  of older pushes) with texts in `common:alertText.*` for the seven raise keys of safety
  (`safety.ews.anchored_near_pipeline`, `safety.collision.risk`) and surveillance
  (`surveillance.{transhipment.suspected, anomaly.navstatus_mismatch, dark.ais_gap,
geofence.entered, fishing.loitering}`): values translated (EWS status, risk band, navigational
  statuses and zone kinds from contracts), numbers and times in the UI locale. Older events, keys
  of newer detectors and incomplete values keep the English text. `messageKey` / `messageParams`
  are no longer listed among the detector data of the drawer. Tests: `alert-text.test.ts` (all
  seven keys in both languages, fallbacks), `alerts-page.test.tsx`, mock seed `a1e03` (English
  text plus key) and `ops-alerts.spec.ts`.
- **Resolution from the push.** `alert:updated` of notification on contracts 0.4.2 carries the
  resolution (`resolvedAt`, `resolvedBy`, `resolutionEventId`, `resolutionReason`,
  `resolutionMessageKey`, `resolutionMessageParams`): the caches take it from the push and the
  extra `GET /alerts/:id` is made only for pushes without it (older notification). Test:
  `alert-lib.test.ts`.
- **Short detector names in badges** (`alertTypeShortLabel` of contracts 0.4.2): the alert type
  badge, the dashboard's recent alerts, the vessel alert tab and the critical toast use the names
  of the analytics pages ("Kapal Gelap", "Penangkapan Ikan Ilegal", …).
- **IMO DCS reports need `report:read`** (spec §8.4): the "Laporan DCS" tab of the CII vessel
  page is hidden from viewers (who read CII but not reports) and `?tab=dcs` falls back to the
  summary. Test: `cii-pages.test.tsx`.
- **Live map: the track is framed in the visible part of the map.** When the selected vessel's
  track is shown it is fitted once (per vessel and range) into the area that the "Lapisan &
  filter" panel and the legend leave free (`overlayFitPadding`, `trackBounds`), zooming in no
  further than the current zoom (at least 12). "Lintasan di peta" on the vessel page opens the
  map with the track shown (`track=1`, kept in the URL). Tests: `map-lib.test.ts`.
- **Zone editor: input right after "Buat zona" was lost.** The editor of `/zones/new` stayed on
  screen while the navigation to the created zone committed, accepted input, and was then
  replaced by the editor of the created zone (the buffer typed meanwhile reverted to 500, "Simpan
  perubahan" stayed disabled). The form is now locked once the zone is created, so input goes to
  the editor of the created zone. `surv-zones.spec.ts` waits for that editor.
- **Container: runtime configuration on a read-only root filesystem.** `config.js` was written
  into the web root, which a read-only root (Helm `readOnlyRootFilesystem`) does not allow: the
  script failed silently and the Pod ignored its `VITE_*` configuration. `config.js` now lives in
  `/etc/nginx/runtime` next to `csp.conf` (served by an `alias`), the one directory to mount
  writable. Base images (`node:24-alpine`, `nginx:1.29-alpine`) are pinned by digest; Dependabot
  `docker` updates them.
- e2e: `axeViolations` waits for finite CSS animations (dialog open) before measuring contrast;
  the audit-log test waits for the list before typing the action filter.
- Unit tests: `testTimeout` 20 s (page tests timed out at 5 s on a busy machine, e.g. when the
  root runs every member's tests at once).

### Changed

- `@darmawanweb/ais-its-contracts` `^0.4.2`; typescript-eslint `^8.74.0` (type-only imports
  fixed by `eslint --fix`: `import type * as React` in the UI primitives).
- `LICENSE` (Private License) added.

### Fixed (found by the browser tests against the real stack, central repository `e2e/ui`)

- Data tables could freeze the page while their list was loading. `DataTable` passed a new
  empty array to TanStack Table on every render while `data` was undefined. When anything
  re-rendered the table in that phase (another query resolving, a realtime push), TanStack Table
  saw new data, reset the page index, updated its state and rendered again, endlessly, in a
  microtask loop. The fetch never completed and the tab stopped responding. This was seen on
  Organizations (platform admin, 69 organizations), API keys and Vessels in about two of three
  loads. The table now keeps one empty array, and only client-paginated tables reset their page
  automatically (server pages live in the caller's state). Regression test:
  `data-table.test.tsx`.
- CII rating scale: the boundary values d1–d4 under the bar no longer run into one another when
  a vessel lies far into band E (or A) and the B–D bands shrink to a few per cent of the bar
  (e.g. attained 151,62 against required 29,80 printed "25,88,031,585,16"). d1 is always
  printed, d4 when it keeps 7 % of the bar to d1, d2 and d3 only when they keep that gap to
  both printed neighbours (`edgeLabelsShown`, unit-tested).

### Backend upgrade (contracts 0.4.1, the services' 0.2.0 releases)

- `@darmawanweb/ais-its-contracts` `^0.4.1` (the release the upgraded services and kit 0.3.1
  use). `pnpm api:generate` over the services' current `openapi.json` produces no change to the
  committed clients.
- **Alert resolution** (notification resolves an inbox alert when its detector publishes
  `alert.resolved.v1` and pushes `alert:updated`): the detail drawer shows who resolved the alert
  (its detector or a user), when (for a detector the end of the condition) and why — the
  producer's `resolutionMessageKey` translated (safety EWS and collision keys with their values,
  e.g. "risiko rendah (CPA 1,02 nm, TCPA 11,8 menit)"), surveillance reasons translated from
  their resolution codes, other reasons in the detector's English words; the timeline names the
  detector and the reason. The inbox keeps a resolved row in place, marked "Baru selesai" and
  "Otomatis" (detector) with the reason as its accessible name, and announces it politely; the
  top bar keeps every cached copy of the alert in step (inbox, map vessel panel, vessel alert
  tab, detail), fetches the detail once per resolution (the push carries no resolver or reason),
  and replaces the toast of a critical alert by "Alert selesai: …".
- Illegal fishing, historical violations: the map's heat layer and the year filter use
  `GET /surveillance/fishing-violations/heatmap` (every record counted per grid cell by the
  service) and `/fishing-violations/years` instead of collecting up to 2 000 records twice in
  the browser; the note under the map counts every record.
- Methodology: the JSON fallback labels the `notification` and `security` domains and the
  `not_implemented` status like the contracts vocabulary (a test compares every value).
- Mock gateway faithful to the 0.2.0 documents: `e2e/mock-server/conformance.test.mjs` (in
  `pnpm test`) calls every documented GET the mock serves and checks the body against the
  service's `openapi.json`. Fixed with it: alert `messageKey` / `messageParams` and the
  resolution fields, reference data `referenceIds`, the live map's vessel type, safety
  `nearestPipeline`, vessel identities (`typeCode`, `vessel`, `relatedVessel`, `vesselA/B`),
  encounter `messageKey` / `messageParams` and `cpaPositions`, real resolution reasons, CII and
  SEEMP `vessel` identities, `baselineCo2Ton`, `includeAll` / `recommended`, scenario
  `vesselName` / `updatedAt`, `search` / `sort` and the rename route (`PATCH
/seemp/scenarios/:id`), surveillance detector `thresholds`, event `messageKey` /
  `messageParams` and resolution `code`, and the fishing-violation `years` / `heatmap` routes.
- Mock gateway platform events: modules may export `events` (consumers of contracts event types,
  e.g. `alert.resolved.v1`), fed by `POST /__mock/events` (`publishMockEvent` in
  `e2e/fixtures.ts`; payload validated with the contracts schema). The alerts module resolves the
  unresolved alert of the `dedupKey` like notification (later occurrence wins, idempotent by
  event id) and pushes `alert:updated`; seeded alerts include detector resolutions.
- Tests: resolution helpers, the pushed resolution in the inbox and the open drawer, a user
  resolution, the bell's resolution toast, fishing-violation years and heatmap, the mock's
  `events` validation, and the e2e flow "a detector resolution shows live in the detail, inbox
  and bell" (plus redelivery ignored). `@/test/realtime` `pushAlert()` delivers a push to the
  stream handlers in component tests.
- Screenshots: `alerts-resolved-{dark,light}`, `surveillance-fishing-history-*`.

### Added

- Every feature module of the first release (see the README feature table): live map, alerts
  and the top bar bell, pipeline EWS, collision risk, surveillance overview / transhipment /
  fishing / dark vessels / navstatus anomalies, zones and the zone editor, dashboard, vessels,
  CII, SEEMP, telemetry, alert rules, administration (organizations, members, API keys,
  reference data, devices, audit log), profile and methodology — with component tests, e2e
  specs and mock gateway modules per feature.
- Role walkthrough `e2e/roles.spec.ts`: super_admin, org_admin, fleet_manager, authority and
  viewer open every sidebar entry and the command palette; no 403, no action the role cannot
  perform, no console error, failed API call or missing translation. Mock accounts
  `orgadmin@pelni.test`, `petugas@ksop-batam.test`, `viewer@pelni.test` (`ROLE_USERS`). Every
  in-app link of a visited page (content and top bar) must lead to a route the role can open, and
  the inbox's acknowledge buttons appear exactly for `alert:ack`.
- Top bar bell: the badge counts the user's unread open alerts (notification 0.2
  `GET /alerts/unread-count`); the popover lists open alerts and moves the read mark
  (`POST /alerts/read`, server time) only when it shows every unread alert, otherwise it says
  how many unread alerts are not shown and offers "Tandai semua dibaca"; without read marks
  (an older notification service) it counts the open alerts as before.
- Shared `DurationText` / `useFormatDuration` / `durationParts` (`common:domain.duration`):
  durations as days, hours and minutes; collision encounters use it instead of plain minutes.
- Quality gates: `pnpm i18n:check` (also in `pnpm test`), `pnpm bundle:report`,
  `pnpm perf:map` (10 000 vessels); development and e2e builds warn on i18n keys that exist in
  no language.
- Shared building blocks promoted from the features: `@/shared/api/problem-copy`
  (`localizeProblem`, `problemSummary`, `problemMessage`, `applyFieldErrors`),
  `useAppLanguage`, `CopyButton`, `MethodChips`, `useMethodName`, `gradeClassName`, `useNow`,
  `nowMs` / `currentYear`, `MAP_FONT`, and `NavItem.end` for section overviews.
- `docs/SCREENSHOTS.md`: gallery of every page by menu section (dark, light, phone).
- Pages use the aggregate endpoints of the services' 0.2 releases instead of browser-side
  workarounds: dashboard `GET /ais/stats/series` (6-hour AIS rate history instead of samples
  taken while the page is open), `GET /alerts/stats/series` (7 local days, no 500-alert cap),
  `GET /safety/stats` (no 5 000-state list), `GET /cii/fleet/fuel` (one request instead of one
  per vessel, no 50-vessel cap); telemetry `readings.csv` (streamed export instead of 40 pages),
  `order=desc` for the newest readings of a vessel, `GET /telemetry/vessels/:mmsi/devices`
  (fleet managers see the vessel's devices read-only); administration: audit names captured by
  auth (`actorName`, `actorEmail`, `orgName`, `targetLabel`), action suggestions
  (`GET /audit-logs/actions`) and the streamed `GET /audit-logs.csv`, per-kind organization
  counts (`GET /organizations/stats`) with member and API key counts per row, invitation resend
  (`POST …/invitations/:id/resend`), API key status, expiry and rotation with a grace period
  (`POST /api-keys/:id/rotate`, the new secret shown once), devices with the server's
  `connectionState`, `vesselName` and broker details (`GET /telemetry/devices/:id/connection`);
  alerts: the streamed `GET /alerts/export.csv` (every matching alert, headers in the UI language,
  `X-Truncated` reported) instead of paging 5 000 alerts in the browser, and the occurrence
  history of an alert (`GET /alerts/:id/occurrences`: raised, escalated, merged with their
  severity) in the detail timeline; vessels: "last seen" of the fleet list in one
  `GET /ais/latest?mmsi=…` per 100 vessels instead of one request per row; surveillance overview:
  one `GET /surveillance/stats/series` (local hours or days) instead of one `GET /stats` per
  bucket; alert rules: delivery success rate and last delivery from
  `GET /notifications/deliveries/summary` (30 days) instead of the latest 50 deliveries; zones:
  the "Global" scope asks geo for `global=true` (list and map) instead of paging every zone
  (up to 30 pages) and filtering in the browser.
- Shared: `downloadServerFile` / `saveTextFile` / `attachmentFilename` (`@/shared/api/download`,
  service CSV exports through the axios instance), `@/shared/lib/fuel-formula` (the contracts
  0.4 grammar with translatable issue codes), `CopyText` (`@/shared/ui/copy-text`),
  `YearSelect` (`@/shared/domain-ui/year-select`), `CiiGradeBadge size="xl"`,
  `useEmissionFormat` (`@/shared/hooks/use-emission-format`), `problemResponse`
  (`@/test/msw/problem`); the mock gateway's `send` passes a string body with a `Content-Type`
  through (CSV routes).

### Added (foundation, before the features)

- E2E mock gateway for parallel feature work: modules `routes/<feature>.mjs` (named after the
  feature, checked at start-up) export `routes` (paths with `:param` segments, literal segments
  win, optional `permission`), `realtime` hooks and `reset`; foundation defaults moved to
  `e2e/mock-server/base/*.mjs` (incl. `GET /me` and `/organizations`), which a feature route
  with the same method and path replaces. Helpers `pageOf` / `cursorPageOf` (spec §5), `can`
  (contracts role matrix), `MockHttpError`.
- Mock realtime server (`e2e/mock-server/realtime.mjs`, socket.io dev dependency): the spec §9
  handshake, rooms, `viewport:set` / `vessel:subscribe` acknowledgements and latest-state
  snapshots, with a validated push API (`positions`, `safety:states`, alerts, `cii:updated`).
  Test controls `/__mock/realtime` and `/__mock/reset` behind `pushRealtime`,
  `waitForRealtimeRoom`, `realtimeConnections`, `expectRealtimeConnected` and
  `resetMockGateway` (`e2e/fixtures.ts`); `e2e/realtime.spec.ts` covers the protocol and the
  live map; `MOCK_REALTIME_SIMULATE=true` moves the demo vessels for development.
- Base mock data follows the DTOs (`VesselSummaryDto`, `SafetyVesselStateDto`) and adds
  `GET /ais/vessels/:mmsi/latest` and `GET /safety/vessels/:mmsi` (the realtime vessel seed).

### Changed

- API clients regenerated again (auth 0.2, safety `GET /safety/stats`, telemetry device fields,
  fleet `POST /fuel-formulas/validate`); `pnpm api:generate` shows no drift against the current
  documents.
- Problem details of text responses (CSV downloads) are parsed, so their codes reach
  `ApiProblem`.
- API clients regenerated from the services' upgraded documents (geo, safety, surveillance,
  emission, telemetry, ais-pipeline, fleet, notification 0.2): MMSI path parameters are strings,
  surveillance events are a union typed by `type` (the nullable-field casts are gone), and the
  UI uses the new fields where they replace workarounds — vessel identities on encounters and
  safety events, the nearest pipeline's name on safety states, `required` / `previousYear` on
  the CII fleet summary (no second page request against emission 0.2).
- The surveillance overview lives at `/surveillance` (`NavItem.end`); `/surveillance/overview`
  redirects there.
- `DateRangePicker label` prefixes the trigger's accessible name as hidden text, so the name
  contains the visible range (WCAG 2.5.3) without wrappers in the features.
- The map layer registry applies MapLibre registrations made while the style is busy (tiles
  loading) when the map becomes idle; the live map's workaround hook is gone.
- Code splitting: the vendor groups no longer capture their dependencies, so Vite's preload
  helper left `vendor-deckgl` and deck.gl is no longer part of the initial load (2.2 MB →
  1.24 MB raw, 657 → 388 kB gzip); MapLibre and deck.gl load with map pages only.
- `findBy*` queries of the unit tests wait up to 4 s (lazy pages under a parallel run).
- `e2e/screenshots.spec.ts` captures the shell (login); the pages come from the features'
  screenshot specs.

### Removed

- The two local first-fuel-formula parsers (vessels and admin, which disagreed on functions and
  error codes), the CII and SEEMP copies of the grade chip, year picker and number formatters,
  the telemetry `CopyText` and admin `Snippet`, three MSW problem helpers, the dashboard's
  rate sampler and per-vessel fuel queries, and the empty `.gitkeep` placeholders of filled
  feature folders.
- `PlaceholderPage`, `UnderConstruction` and the placeholder alerts bell (every module is
  built; the `topbar.alerts` slot renders nothing without an owner), and the feature copies of
  the shared helpers above (five `localizeProblem`, three `problemMessage`, six contracts
  locale hooks, six copy buttons, three method chip lists, two grade styles, two map fonts,
  three clocks, the map's `useNow` and layer workaround, three date-range name workarounds),
  and the surveillance `DurationText` / `durationParts` with its `duration` strings.

### Fixed

- Dialogs reopened while closing (e.g. the command palette right after a selection) rendered
  under their own overlay: the overlay faded out faster than the content, so its portal was
  re-appended after the content; overlays of dialogs, alert dialogs and sheets now use the
  content's duration (the role walkthrough failed on it intermittently).
- `pnpm perf:map` imported `playwright`, which the app does not depend on (now
  `@playwright/test`), and read the JS heap before enabling the CDP `Performance` domain (0 MB).
- CII vessel summary showed the reduction factor as "11%%"; the SEEMP year pickers rendered
  "Otomatis" in the monospace font; the API key guide still said keys never expire.
- The surveillance overview labelled daily buckets with times when the range started mid-day.
- A full page load no longer restores the scroll position of a different page
  (`ScrollRestoration getKey`).
- CII grade badges use near-black text on B, C and D (white failed WCAG AA on those colours).
- The smoke test's methodology selector matched every "N metode" text.

- Final review (shared): overlays opened without a `DialogTrigger` (controlled `open` from a
  button, a table row, a menu item or a shortcut) returned keyboard focus to `<body>`; the
  shared `DialogContent`, `SheetContent`, `DrawerContent` and `AlertDialogContent` now return
  it to the opener (or, when a menu item opened it, the menu's trigger). Their close buttons
  are named with `common:actions.close` by default (ten dialogs announced "Close").
- Maps embedded in scrolling pages (dashboard, zones, surveillance, vessel live tab, alert and
  collision maps) captured the mouse wheel and one-finger drags: `MapView` defaults to
  `interaction="embedded"` (MapLibre cooperative gestures: Ctrl/⌘ + scroll zooms, two fingers
  pan, localized hint) outside full-bleed routes. MapLibre's own UI strings (zoom, compass,
  attribution, canvas label) follow the UI language and are rebuilt on a language switch.
- Live map seed: `GET /ais/latest` asked for 5 000 vessels and ignored `X-Truncated`, and both
  seed requests used the services' 24-hour default although the store prunes after 30 minutes
  (vessels flickered in and out on every pan). The seed now asks for the services' maximum
  (50 000 positions, 10 000 safety states) with `since` = the store's window, and a cut list
  shows "Perbesar peta: lebih dari N kapal…" in the status bar (`useViewportPositions` returns
  `truncated`). `pnpm perf:map` also serves the 10 000 vessels through `GET /ais/latest`.
- Date ranges picked in the calendar excluded their last day (the end was that day's 00:00; a
  single-day pick returned nothing): the picker and `toIsoRange()` end a date-only range at the
  end of that local day (`inclusiveRange`); the audit log and CII segments get whole days and
  the alerts page's own workaround is gone. The calendar's buttons are labelled in the UI
  language (react-day-picker `id` / `enUS` locales).
- Accessibility: tables and fuel-formula code blocks that scroll sideways at 390 px are
  focusable named regions (`useScrollRegion`, shared `Table`); interactive `DataTable` rows
  answer Enter and Space on the row itself only, expose the selected row as `aria-current` and
  tell screen readers what activating them does (`rowActionLabel`, default "tekan Enter untuk
  membuka detail"); the 404 page, the shell's 403 and the route error pages have their h1
  (`titleAs` on `EmptyState` / `ErrorState` / `ForbiddenState`); the sidebar, the map side
  panel, the methodology contents and the vessel editor column are named landmarks; the mobile
  map drawer has a close button and no duplicate description; `MethodInfo` prefetches the
  catalog, so its buttons carry the method name (never a raw id) before the first open.
- Contrast: focus indicators use the full-strength `--ring` (the base rule drew it at 50 %,
  1.9:1 in the light theme; the light ring is also darker, ≥ 3.3:1 on every surface and the
  selected row), `ring-ring/50` utilities became `ring-ring`; the error trace line and the
  method id use `text-muted-foreground` at 12 px; semantic badges use opaque tints and the
  selected row a lighter tint plus an inset bar, so badges keep AA on selected and hovered rows.
- Collision risk badges use the magenta / pink (dashed) of the map rings and the legend
  (`--collision-high`, `--collision-medium`, badge variants `collisionHigh` /
  `collisionMedium` with the ring glyph) instead of the EWS red and amber.
- `StatCard` labels wrap to two lines and descriptions wrap (390 px KPI grids cut them);
  `Section` headers have two fixed layouts by card width (container query): actions in the title
  row on wide cards, under the description and aligned with the title on narrow ones.
- `StatCard unavailable`: a tile whose query failed shows "—" and "Data belum tersedia"
  instead of 0 (organizations, members, devices and alert-rules tiles; the safety pages and
  the dashboard already did). The vessel live panel says "Arah gerak (COG)" / "Haluan (HDG)"
  like the map, and its empty state names the 30-minute live window.
- Changing the user, organization or roles also clears the mutation cache (variables and
  results of the previous session, e.g. a one-time secret), not only the query cache.
- Mock fidelity: `GET /cii/fleet/summary` answers the emission 0.2 item (`required`,
  `zPercent`, `typeCode`, `imo`, `previousYear`; `?legacy=1` keeps the 0.1 shape), so `/cii`
  sends one request; the mock `GET /ais/latest` honours `since`.

### Security

- Client-built CSV exports (`downloadCsv`: surveillance overview, transhipment events and
  results, fishing, dark, anomaly, zones) neutralise text cells starting with `=`, `+`, `-`,
  `@`, TAB or CR with a leading `'`, the services' rule (numbers stay numbers).
- The production CSP no longer reports a violation on every page load: zod runs `jitless`
  (`src/shared/lib/zod-setup.ts`, imported before any schema parses), and `e2e/csp.spec.ts`
  serves the image's CSP on every document and fails on any `securitypolicyviolation`.
- The image's Content-Security-Policy is generated at container start from the configured
  origins (`docker/40-runtime-config.sh` → `/etc/nginx/runtime/csp.conf`): `connect-src` and
  `img-src` allow only the API, realtime (https + wss), Martin tiles, basemap style and raster
  tile hosts plus `CSP_CONNECT_ORIGINS` / `CSP_IMG_ORIGINS` (e.g. the vessel photo storage),
  instead of every `https:` / `wss:` / `ws:` host; `docker/smoke-test.sh` checks it.
- `pnpm audit --prod` is clean: overrides for `fflate` ≥ 0.7.5 and `image-size` ≥ 2.0.3
  (transitive through `@deck.gl/geo-layers` → `@loaders.gl/3d-tiles`, never bundled); CI runs
  the audit.

### Changed (foundation, before the features)

- Playwright: each run builds into `node_modules/.e2e/web-<port>` and writes
  `test-results/<port>`; ports in use are an error unless `E2E_REUSE_SERVERS=true`, so runs
  with their own `E2E_WEB_PORT` / `E2E_MOCK_PORT` can proceed in parallel in one checkout.

### Fixed (foundation, before the features)

- Map: MapLibre's web worker is registered (`setWorkerUrl` + `?url` import) before any map is
  created; GeoJSON sources (`useMapLibreLayers`), vector basemaps and `/tiles` render again.
- Sign-out: a failed `POST /auth/logout` is reported (toast with retry, background retries); a
  non-secret pending marker stops page loads from restoring the session from the refresh
  cookie (they call `/auth/logout` instead) until the revocation succeeds. The request uses
  fetch `keepalive` and the cross-tab refresh lock.
- Session: a refresh that completes after a sign-out is dropped (session generation counter;
  token broadcasts carry their source and are ignored while signed out or a sign-out is
  pending). Token expiry is derived from `expiresIn` only (skewed client clocks no longer cause
  a refresh every 5 s). Outside secure contexts a localStorage lease replaces the Web Locks API.
- Realtime: rejected handshakes and server-side disconnects are retried with backoff, a newly
  adopted token reconnects a socket that is down, and user/role changes re-handshake.
- Post-login redirects resolve the target as a URL (backslashes, control characters and other
  origins fall back to the dashboard instead of crashing).
- Accessibility: light-theme semantic colours meet WCAG AA as text, badge tint and button fill;
  names of the language toggle, search button and user menu contain their visible text; map
  pages have an h1 (`MapPageLayout` `title`); method cards use h2; the command palette moves
  focus to the page after a selection; scrolling formulas are keyboard focusable.
- Methodology page no longer scrolls horizontally (grid items `min-w-0`, formulas scroll in
  their box).
- Map legend and rings: medium collision risk is pink and dashed (high risk stays magenta and
  solid); the selected vessel keeps its safety ring under a separate selection halo.
- Dashboard: "Kapal terlacak" counts the platform's active vessels (`GET /ais/stats`), and
  "Alert terbuka" shows `GET /alerts/summary` (refreshed by the alert stream).
- nginx: `/assets/` is a `^~` location (hashed fonts get the immutable cache) and missing assets
  answer 404 with `no-store`.

### Changed (foundation review)

- Shell slots `topbar.actions` and `sidebar.footer` take any number of contributions
  (`{ component, order }`); `topbar.alerts` has a single owner and a second claim fails at
  start-up.
- ESLint: the local rule `ais/boundaries` (scripts/eslint-boundaries.mjs) enforces feature
  isolation for aliases and relative paths.
- E2E: the `e2e` project runs every `e2e/**/*.spec.ts` except the screenshots (`pnpm test:e2e`,
  CI); the mock gateway loads `e2e/mock-server/routes/*.mjs` (one file per feature); axe-core
  checks every sidebar page in both themes and a layout spec checks horizontal overflow.
- API clients generated for every service (auth, fleet, ais-processor, ais-ingestor,
  telemetry, emission, geo, safety, surveillance, notification).

## [0.1.0] - 2026-11-21

Foundation of the v2 web application (AIS Maritime Intelligence). Replaces the MVP frontend
(`ais-its-cii-seemp-fe`, Leaflet + direct `/api/v1` calls); the MVP remains on `mvp-version`.

### Added

- Tooling: Vite 8, React 19, TypeScript 6 (strict), Tailwind CSS 4, ESLint 9 flat config
  (typescript-eslint type-checked, react-hooks, jsx-a11y, TanStack Query, feature isolation
  rules), Prettier, husky + lint-staged + commitlint, vitest + Testing Library + MSW 2,
  Playwright smoke tests and screenshots, orval API generation.
- Design system: dark-first tokens with a light theme, Inter + JetBrains Mono (self-hosted),
  shadcn/ui-style primitives on Radix, domain components (CII grade, EWS, severity, collision
  risk and navstatus badges, MMSI/coordinate/unit formatters, DataTable with page and cursor
  adapters, StatCard, PageHeader, Section, KeyValueList, ConfirmDialog, Empty/Error states with
  RFC 9457 problem details, MethodInfo with KaTeX, DataAttribution).
- App shell: collapsible sidebar with the sections of spec §14, top bar with organization
  switcher, command palette (pages, vessel search, actions), realtime status, alerts bell slot,
  theme and language toggles, user menu; 404 and error boundaries; feature modules discovered
  from `src/features/*/routes.tsx` with per-feature i18n namespaces (id/en).
- Authentication: login with MFA step, forgot/reset password, invite acceptance, in-memory
  access token, refresh-cookie bootstrap, single-flight and cross-tab-safe refresh, retry on
  401, logout, org switch, `useSession` / `usePermission` / `useCanAccessOrg`, route guards.
- API layer: shared axios instance (bearer, X-Request-Id, refresh-on-401, ApiProblem), query
  client defaults, query key convention, orval configuration per service (skips services
  without `openapi.json`).
- Realtime: socket.io manager on `/ws` with token refresh on reconnect, normalized vessel store
  merging positions and safety states, REST seeding, hooks for viewport, vessel, alerts and CII.
- Map: MapView (MapLibre GL + deck.gl MapboxOverlay), basemap switcher (dark vector / OSM /
  Esri satellite), layer registry, viewport hook, vessel icon atlas from the legacy ship icons
  with heading rotation and safety rings, legends, full-bleed map page layout.
- Stub pages for every planned module, a live map, a dashboard scaffold and a methodology
  catalog page.
- Delivery: Dockerfile (node:24-alpine → nginx:1.29-alpine, non-root, runtime `/config.js`),
  nginx configuration, `.env.example`, CI, release and Dependabot workflows, feature guide.

### Removed

- MVP source code (`src/` pages, Leaflet maps, hard-coded data) and its reusable build/deploy
  workflows (SSH deployment); legacy assets kept: logo and ship-type icons.
