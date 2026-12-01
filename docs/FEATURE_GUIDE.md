# Feature guide — building a module of AIS Maritime Intelligence

This guide is the contract between the **app foundation** (`src/app`, `src/shared`, the e2e
harness) and the **feature modules** (`src/features/<id>`). Follow it and several engineers can
work in parallel without touching the same files.

> Golden rule: **edit only inside your feature folder** (plus your own e2e spec and mock route
> file, §10). Everything you need from the shell, auth, API, realtime, map and design system is
> already exported from `@/shared/*`. If something is missing there, ask the foundation owner
> (or open a PR that only touches `src/shared`) — do not copy it into your feature and do not
> import another feature.

## 1. Folder layout

```
src/features/<id>/            id = folder name = i18n namespace (kebab-case)
  routes.tsx                  REQUIRED — exports `feature` (defineFeature); discovered automatically
  i18n/id.json, i18n/en.json  REQUIRED — translations of the namespace <id> (Bahasa Indonesia first)
  pages/<name>-page.tsx       one component per route, named export (e.g. `CiiPage`)
  components/                 feature components (PascalCase exports, kebab-case files)
  api/                        hand-written query/mutation hooks wrapping generated clients
  hooks/                      feature hooks (state, derived data, realtime wiring)
  lib/                        pure helpers (formatters, mappers) — unit tested
  **/*.test.ts(x)             unit/component tests next to the code
e2e/<id>.spec.ts              Playwright spec of the feature (picked up automatically)
e2e/mock-server/routes/<id>.mjs   mock endpoints + realtime hooks of the feature (auto-loaded, §10)
```

Adding a new feature module is exactly that: a new folder with a `routes.tsx` — no shell, router
or navigation file changes. At start-up `src/app/features.ts` validates every module (folder =
`id`, unique ids, single owner of single-owner slots) and fails loudly otherwise.

Every module of the first release is built: `dashboard`, `map`, `alerts`, `safety` (EWS,
collision), `surveillance` (overview, transhipment, fishing, dark, anomaly), `vessels`, `cii`,
`seemp`, `telemetry`, `zones`, `alert-rules`, `admin` (organizations, members, api-keys,
reference-data, devices, audit-log), `profile`, `methodology`; `auth` is the foundation's. The
README lists every page with the services it calls. A new module starts from a copy of the
smallest one that looks like it (e.g. `methodology` for a read-only page).

### Suggested ownership (three engineers)

| Engineer                | Features                                                                         |
| ----------------------- | -------------------------------------------------------------------------------- |
| A — Operations & safety | `map`, `alerts` (incl. the top bar bell slot), `safety`, `surveillance`, `zones` |
| B — Fleet & emissions   | `dashboard`, `vessels`, `cii`, `seemp`, `telemetry`, `methodology`               |
| C — Settings & identity | `admin`, `alert-rules`, `profile`                                                |

## 2. `routes.tsx` contract

```tsx
import { Leaf } from 'lucide-react';

import { defineFeature, lazyPage } from '@/shared/feature';

import { CiiTopbarBadge } from './components/cii-topbar-badge';
import en from './i18n/en.json';
import id from './i18n/id.json';

export const feature = defineFeature({
  id: 'cii', // must equal the folder name
  i18n: { id, en }, // registered as namespace "cii"
  routes: [
    // mounted inside the authenticated shell
    {
      path: 'cii', // relative to "/" (→ /cii)
      handle: { titleKey: 'cii:cii.title', permission: 'cii:read' },
      lazy: lazyPage(() => import('./pages/cii-page'), 'CiiPage'), // code-split page
    },
    {
      path: 'cii/:mmsi',
      handle: { titleKey: 'cii:detail.title', permission: 'cii:read' },
      lazy: lazyPage(() => import('./pages/cii-detail-page'), 'CiiDetailPage'),
    },
  ],
  nav: [
    // sidebar entries (sorted by section, order)
    {
      id: 'cii.cii',
      section: 'fleet', // operations | safety | surveillance | fleet | settings | knowledge
      order: 30, // 10, 20, 30… leave gaps for new items
      path: '/cii',
      labelKey: 'cii:nav.cii',
      icon: Leaf, // lucide-react icon
      permission: 'cii:read', // hidden when missing (array = any of)
      keywords: ['cii', 'emisi', 'co2'], // command palette search
      // end: true — active only on exactly this path (a section overview such as
      // /surveillance next to /surveillance/dark; NavLink matches by prefix otherwise)
    },
  ],
  commands: [], // optional extra command palette actions
  slots: { 'topbar.actions': { component: CiiTopbarBadge, order: 30 } }, // optional (§8)
});
```

- **Route handle** (`AppRouteHandle`): `titleKey` (document title + breadcrumb), `permission`
  (the shell renders 403 when missing — every matched route is checked), `layout: 'full-bleed'`
  (no shell padding; used by map pages).
- Pages are **named exports** loaded with `lazyPage()`; never import pages eagerly in
  `routes.tsx` (it is part of the main bundle). Components used by `slots` are imported eagerly:
  keep them small.
- `publicRoutes` are only for pages outside the shell without authentication (auth uses it).
- Route data: prefer TanStack Query in components; if you add a route `loader`, it must not
  fetch tenant data before the permission check (use queries instead).
- Contract used by other modules: **vessel detail lives at `/vessels/:mmsi`** (the command
  palette and the live map link there).

## 3. Translations

- UI default is **Bahasa Indonesia**; English must have the same keys.
- Use your namespace: `const { t } = useTranslation('cii'); t('cii.title')`. Keys of other
  namespaces: `t('common:actions.save')`, `t('common:nav.sections.fleet')`.
- Shared strings (actions, errors, table, units, map, method popover) live in the `common`
  namespace (`src/shared/i18n/locales/*/common.json`, foundation-owned). Do not add feature
  strings there.
- Domain labels come from contracts, never hard-coded: `NAV_STATUS_LABELS`, `EWS_STATUS_LABELS`,
  `COLLISION_RISK_LABELS`, `ALERT_SEVERITY_LABELS`, `alertTypeLabel()`, `ZONE_KIND_LABELS`,
  `ROLE_LABELS`, `CII_GRADE_LABELS` (or the domain components that wrap them), indexed with
  `useAppLanguage()` (`@/shared/i18n`, `'id' | 'en'` = the contracts `Locale`).
- `pnpm i18n:check` (also part of `pnpm test`, `scripts/i18n-check.mjs`) fails when a key is in
  one language only (plural forms count once: Indonesian has only `_other`), a value is empty,
  the `{{placeholders}}` of a key differ between the languages, or a namespace is never used.
  Development and e2e builds warn `[i18n] missing key <ns>:<key>` for keys that exist in no
  language (optional lookups pass a `defaultValue`); the role walkthrough fails on them.
- Shared components translate their own strings: the close (X) button of `DialogContent` /
  `SheetContent` is `common:actions.close` (no `closeLabel` needed), the calendar's buttons and
  MapLibre's controls follow the UI language.
- Numbers/dates: `formatNumber`, `formatDateTime`, `formatRelativeTime` (`@/shared/lib/format`),
  `<UnitValue unit="knots" />`, `<DurationText minutes={…} />`, `<CoordinateText />`,
  `<MmsiText />`.

## 4. Data: generated clients, queries, errors

1. Every service publishes its `openapi.json`, and `pnpm api:generate` writes
   `src/shared/api/generated/<service>/` (orval, TanStack Query v5 hooks + TS types) for
   `auth`, `fleet`, `ais-processor`, `ais-ingestor`, `telemetry`, `emission`, `geo`, `safety`,
   `surveillance` and `notification` (`generated/manifest.json` lists them and any skipped
   service). Re-run it when a service changes its document. Generated code is committed and
   **never edited by hand**.
2. Use generated hooks directly or wrap them in `src/features/<id>/api/*.ts`. Files are split
   per OpenAPI tag and hooks are named after the `operationId`
   (`VesselsController_list` → `useVesselsControllerList`):

   ```ts
   import {
     getVesselsControllerListQueryKey,
     useVesselsControllerList,
   } from '@/shared/api/generated/fleet/vessels/vessels';
   import type { VesselSummaryDto } from '@/shared/api/generated/fleet/model';

   const vessels = useVesselsControllerList({ search, page, pageSize });
   await queryClient.invalidateQueries({ queryKey: getVesselsControllerListQueryKey() });
   ```

   Options go through `{ query: { … } }` (e.g. `useStatsControllerDescribe({ query: {
refetchInterval: 30_000 } })`, see `src/features/dashboard`). Every generated call goes
   through the shared axios instance (`src/shared/api/mutator.ts`): bearer token,
   `X-Request-Id`, refresh-on-401 with one retry, and errors as `ApiProblem`.

   Generated layout, per service folder `auth`, `fleet`, `ais-processor`, `ais-ingestor`,
   `telemetry`, `emission`, `geo`, `safety`, `surveillance`, `notification`:
   - `<service>/<tag>/<tag>.ts`, one file per OpenAPI tag in kebab-case
     (`fleet/vessel-types/vessel-types.ts`, `notification/alert-rules/alert-rules.ts`): per
     operation the fetcher (`vesselsControllerList`), the hook (`useVesselsControllerList`),
     `get…QueryKey` and `get…QueryOptions`; mutation hooks take `{ data }` or `{ id, data }`.
   - `<service>/model/` the DTO types (`@/shared/api/generated/<service>/model`);
     `<service>/index.ts` re-exports every tag.
   - Query keys are the request URL (`['/api/v2/zones', params]`): the key getter without
     params invalidates every list of that endpoint.
   - Names are unique **per service only**: `useEventsControllerList`, `useEventsControllerGet`
     and `useDetectorsControllerList` exist in `safety` and `surveillance`,
     `useMethodologyControllerDescribe` in nine services, and DTO names such as `PageMetaDto`
     repeat. Import from the service's path and alias when a file needs two:

     ```ts
     import { useEventsControllerList as useSafetyEvents } from '@/shared/api/generated/safety/events/events';
     ```

   - Not for the UI: `auth/internal` (service-to-service, not routed by the gateway) and
     `ais-ingestor` `POST /ingest/ais` (feed pushers); `GET /ingest/status` is `super_admin`
     only (feed monitoring).

3. Only for an endpoint that is missing from a document, call `http` (`@/shared/api/http`) from
   your `api/` folder with the spec's path (`/api/v2/...`) and validate the response with zod.
   Never call the session endpoints (`/auth/login|refresh|logout|switch-org`) yourself: use
   `@/shared/auth` (`login`, `logout`, `switchOrganization`, `useSession`).
4. Hand-written query keys: `serviceKeys('fleet').resource('vessels').list(params)` →
   `['fleet', 'vessels', 'list', params]` (`@/shared/api/query-keys`).
5. Errors: `query.error` is an `ApiProblem` (RFC 9457: `status`, `code`, `title`, `detail`,
   `errors[]`, `traceId`, `retryAfterSeconds`). Render with `<ErrorState error={query.error}
onRetry={query.refetch} />`; map form errors with `problem.fieldErrors()` →
   `form.setError(field, { message })`. 4xx are never retried. The services answer in English;
   translate the codes your feature knows with `@/shared/api/problem-copy`:
   - `localizeProblem(error, copies)` → an `ApiProblem` with your `{ CODE: { title, detail } }`
     copy (status, code, field errors and trace id kept) for `<ErrorState>`;
     `problemSummary(error, copies)` is the same as one line for a toast;
   - `problemMessage(t, error)` reads `problems.<CODE>` of your namespace (`{{seconds}}` = the
     Retry-After) and falls back to the shared network / 429 / 403 / 5xx messages;
     `applyFieldErrors(t, error, form.setError, fields)` puts `VALIDATION_FAILED` field errors on
     a form (`fieldErrors.<code>` of your namespace, else the server message).
6. Lists: page-based (`{ data, meta }`) → `usePageState()`; cursor-based
   (`{ data, page: { nextCursor } }`) → `useCursorState()`; both plug into `<DataTable
pagination={…} />` (see `src/shared/domain-ui/data-table`). CSV export: `downloadCsv()`
   (`@/shared/lib/csv`) — formula-safe like the services' exports: text cells starting with
   `=`, `+`, `-`, `@`, TAB or CR get a leading `'`, so pass figures (coordinates, counts) as
   numbers, never as preformatted strings.
7. Tenancy: the cache is cleared on logout and reset when the user, the active organization or
   the roles change — do not keep tenant data in Zustand/localStorage.
8. Prefer the services' aggregates over browser-side joins: time series (`/ais/stats/series`,
   `/alerts/stats/series`, `/surveillance/stats/series`), counts (`/safety/stats`,
   `/organizations/stats`, `/notifications/deliveries/summary`, `/cii/fleet/fuel`), batch lookups
   (`/ais/latest?mmsi=a,b,c`, `/vessels?mmsi=…`, `/users?ids=…`), streamed exports (`*.csv`) and
   identities embedded in records (`vessel`, `actorName`, `vesselName`). A request per table row
   or a client-side loop over list pages is a missing endpoint: report it as an API gap.

## 5. Permissions and session

- Route level: `handle.permission` (403 page by the shell).
- Element level: `<Can permission="vessel:write"><Button…/></Can>`; in code
  `usePermission('alert:ack')` (a list means "any of"); super_admin has every permission.
- Section level: `<RequirePermission permission="seemp:simulate" fallback={null}>`.
- Tenant-private records (spec §8.5): `useCanAccessOrg(record.orgId)`.
- Session: `useSession()` → `{ userId, orgId, roles, email, name, isPlatformAdmin, memberships }`.
  Never read the token yourself (it is in memory only, `getAccessToken()` is for infrastructure).
- Sign-out: `logout()` ends the local session at once in every tab and resolves to
  `{ revoked }` once `POST /auth/logout` succeeded or failed. A failed revocation is handled by
  the foundation (toast with retry, background retries, no session restore from the cookie):
  features only navigate to the login page.

## 6. Map

Integration: **MapLibre GL + `@deck.gl/mapbox` `MapboxOverlay` (overlaid, `interleaved: false`)**,
wrapped by `<MapView>` (`@/shared/map`). deck.gl layers survive basemap switches; MapLibre
sources/layers are re-added automatically after a switch. MapLibre's web worker is registered
by the foundation (`src/shared/map/maplibre-setup.ts`), so GeoJSON sources, vector basemaps and
Martin tiles (`/tiles`, the token is added by `transformRequest`) work out of the box.

```tsx
import { MapPageLayout, MapView, useDeckLayers, useMapLibreLayers, useMapViewport,
  VesselLayer, VesselSafetyLegend } from '@/shared/map';
import { useViewportPositions } from '@/shared/realtime';

function ZonesLayer({ data }: { data: FeatureCollection }) {
  const layers = useMemo(() => [new GeoJsonLayer({ id: 'zones', data, pickable: true,
    getFillColor: [56, 189, 248, 40], getLineColor: [56, 189, 248, 200] })], [data]);
  useDeckLayers('zones', layers, { order: 10, getTooltip: (info) => info.object?.properties?.name ?? null });
  return null;
}

function PipelinesLayer({ data }: { data: FeatureCollection }) {   // MapLibre (worker-parsed)
  useMapLibreLayers('pipelines', { type: 'geojson', data }, [
    { id: 'pipelines-line', type: 'line', source: 'pipelines', paint: { 'line-color': '#f59e0b', 'line-width': 2 } },
  ]);
  return null;
}

function Live() {                       // must be rendered INSIDE <MapView>
  const viewport = useMapViewport();    // { bbox, zoom, center } debounced on moveend
  const { vessels } = useViewportPositions(viewport.bbox, viewport.zoom);
  return <VesselLayer vessels={vessels} onSelect={(v) => …} />;
}

export function EwsPage() {
  const { t } = useTranslation('safety');
  return (
    <MapPageLayout                       // route handle: { layout: 'full-bleed' }
      title={t('ews.title')}             // REQUIRED: the page's (visually hidden) h1
      map={<MapView><ZonesLayer data={…} /><PipelinesLayer data={…} /><Live /></MapView>}
      bottomLeft={<VesselSafetyLegend />}
      sidePanel={…} sidePanelOpen={…} onSidePanelOpenChange={…}
    />
  );
}
```

- Layer order (`order`): heatmaps 5, zones 10, tracks/encounters 50, vessels 100 (higher on top).
- Create deck layers in `useMemo`; pass a new `data` to update. Use deck `TextLayer` for labels
  (raster basemaps have no glyphs) with `fontFamily: MAP_FONT` (`@/shared/map`). MapLibre
  GeoJSON: `useMapLibreLayers(id, source, layers)` (the source id is the registration `id`); a
  registration made while the style is busy (`isStyleLoaded()` is also false while tiles load)
  is applied when the map becomes idle, and every registration is re-added after a basemap
  switch.
- Components that need the map (`useMapViewport`, `useDeckLayers`, `useMapEvent`) must be
  children of `<MapView>`; floating panels outside it use `MapPageLayout` slots (`topLeft`,
  `topCenter`, `bottomLeft`, `sidePanel`) or `<MapPanel>`.
- Vessel markers: `vesselTypeGroup(typeCode)` gives the type group (cargo, tanker, passenger,
  fishing, service, other, unknown) and `shipIconName(group)` its slim ship marker in the atlas,
  coloured with `VESSEL_TYPE_COLORS` (`@/shared/theme/tokens`); `vesselIconName(typeCode)` keeps
  the finer ship-type category (type filter, hover card). Rotation uses heading, else COG. **Safety rings** use colour and line
  style (`SAFETY_COLORS`, `SAFETY_RING_STYLES` in `@/shared/theme/tokens`): EWS danger red and
  collision high magenta (solid, 3 px), EWS warning amber (solid, 2 px), collision medium pink
  (dashed); the selected vessel gets a separate cyan halo and keeps its ring. Reuse
  `safetyRingKind()` / `VesselSafetyLegend` (legend shapes `ring` and `ring-dashed`) instead of
  new colours, and never encode a state by colour alone.
- Drawing zones: `terra-draw` + `terra-draw-maplibre-gl-adapter` with `useMapContext().map`.
- Attributions are always visible (MapLibre attribution control is non-compact). Wherever you
  show weather-derived values add `<DataAttribution provider="open-meteo" />`.
- Basemap: user choice (persisted); dark vector when `VITE_MAP_STYLE_URL` is set, OSM raster
  fallback, Esri satellite. Default centre Batam (1.143238, 103.856406).
- Gestures: `<MapView>` defaults to `interaction="embedded"` outside full-bleed routes — the
  page keeps the mouse wheel and one-finger drags (Ctrl/⌘ + scroll zooms, two fingers pan,
  with a localized hint) — and to `"full"` on full-bleed routes. Pass `interaction` only to
  override that.
- A new external host the map needs (another basemap, a tile CDN) must also be allowed by the
  image's CSP: the configured basemap and tile URLs are added automatically, anything else
  through `CSP_CONNECT_ORIGINS` / `CSP_IMG_ORIGINS` (README, Docker).
- E2E: the Playwright build exposes the live maps as `window.__AIS_E2E_MAPS__` (MapLibre `Map`
  instances, newest last) to assert MapLibre layers with `queryRenderedFeatures`
  (`e2e/map.spec.ts`); deck.gl layers are asserted through the UI (counts, panels).

## 7. Realtime

`@/shared/realtime` (socket.io client of spec §9, started by the app):

| Hook                                        | Use                                                                      |
| ------------------------------------------- | ------------------------------------------------------------------------ |
| `useRealtimeConnection()`                   | `{ status, connected, error }`                                           |
| `useViewportPositions(bbox, zoom)`          | joins tile rooms, seeds from REST, returns throttled vessels in the bbox |
| `useVesselSnapshot({ bbox?, throttleMs? })` | the live store of this tab (vessels of map views and subscriptions)      |
| `useVesselLive(mmsi)`                       | joins `vessel:<mmsi>`; latest position + safety state of one vessel      |
| `useAlertStream((alert, kind) => …)`        | `alert:raised` / `alert:updated`                                         |
| `useCiiUpdates((update) => …)`              | `cii:updated` of the active organization                                 |

`alert:updated` also announces a **resolution**: notification resolves the inbox alert when its
detector publishes `alert.resolved.v1` (`status: 'resolved'`), or a user resolves it. The push is
a `RealtimeAlert` without the resolver or the reason: the top bar bell (mounted for every user
with `alert:read`) patches every cached copy of the alert (`syncAlertPush`, list pages and
detail) and fetches `GET /alerts/:id` once, so lists that show an alert's status update without
work in your feature. Show the resolution with the alerts feature's fields (`resolvedBy` null +
`resolutionEventId` = its detector; `resolutionMessageKey` / `resolutionMessageParams` for the
text, `resolutionReason` in English otherwise); do not derive "resolved by the detector" from a
push alone. Handlers must not rely on another handler having patched the cache first: compare
`kind === 'updated' && alert.status === 'resolved'` with your own state.

Records merge position and safety state per MMSI, ignore out-of-order messages and are pruned
after 30 minutes without data. The REST seed uses the same window (`since` = now − 30 min,
`seedSince()`) and the services' maximum page (`SEED_POSITION_LIMIT`, `SEED_SAFETY_LIMIT`);
`useViewportPositions()` returns `truncated` when a service cut the list (tell the user to zoom
in), and a page that seeds through TanStack Query uses `fetchSeedPositions` /
`fetchSeedSafety` (`@/shared/realtime`), which report the same. The store only holds what this tab subscribed to: for platform
counts use the REST API (e.g. `GET /ais/stats` `activeVessels`). Invalidate queries from the
stream handlers (e.g. `useAlertStream(() => invalidateQueries({ queryKey:
getAlertsControllerSummaryQueryKey() }))`) instead of keeping a second copy of server state.
Reconnection is the foundation's job: fresh tokens on every handshake, retries with backoff
after rejected handshakes and server disconnects, re-handshake on user/org/role changes, and
viewport/vessel subscriptions replayed after every reconnect.

## 8. Shell slots and the command palette

| Slot             | Owners                                                                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `topbar.alerts`  | single owner — the `alerts` feature's bell (nothing renders without an owner); a second feature claiming it fails at start-up           |
| `topbar.actions` | any number of features: `{ component, order }` (or a list of them), rendered left of the bell by `order` (default 100), then feature id |
| `sidebar.footer` | same as `topbar.actions`, rendered above the desktop sidebar footer                                                                     |

```ts
slots: {
  'topbar.alerts': AlertsBell,                                   // alerts feature only
  'topbar.actions': [{ component: AlertStreamListener, order: 10 }, { component: Quick, order: 20 }],
}
```

A slot component renders in every page of the shell: keep it light (no heavy queries; render
`null` for background listeners).

- `commands: [{ id, labelKey, icon, permission, perform: ({ navigate }) => … }]` adds palette
  actions. Nav entries appear in the palette automatically; vessel search calls
  `GET /api/v2/vessels?search=` and opens `/vessels/:mmsi`. After a selection the palette moves
  focus to the content area (`#main-content`).

## 9. UI building blocks

- Primitives (`@/shared/ui/*`, shadcn/ui on Radix): button, input, textarea, label, select,
  checkbox, switch, radio-group, dialog, alert-dialog, sheet, drawer (vaul), dropdown-menu,
  popover, tooltip, tabs, table, badge, card, skeleton, separator, scroll-area, sonner toasts
  (`toast`), command (cmdk), form (react-hook-form + zod 4 via `@hookform/resolvers/zod`),
  alert, avatar, pagination, calendar, date-range-picker (`toIsoRange()`), progress,
  toggle-group, collapsible, kbd, spinner.
- Domain components (`@/shared/domain-ui`): `PageHeader`, `Section`, `StatCard`, `KeyValueList`,
  `DataTable` (+ `DataTableColumnHeader`, `usePageState`, `useCursorState`), `EmptyState`,
  `ErrorState`, `ForbiddenState`, `ConfirmDialog`, `CiiGradeBadge`, `EwsStatusBadge`,
  `CollisionRiskBadge`, `SeverityBadge`, `NavstatusLabel`, `MmsiText`, `CoordinateText`,
  `UnitValue`, `DurationText` (minutes as "1 hr 4 j 12 mnt" / "1 d 4 h 12 min";
  `useFormatDuration()` in `@/shared/hooks/use-format-duration` for the same text in strings),
  `MethodInfo`, `MethodChips` (named method chips with their popovers, `limit` for a "+N"
  toggle, `label`, `nameOf` for names the catalog lacks), `DataAttribution`.
- Overlays: `DialogContent`, `SheetContent`, `DrawerContent` and `AlertDialogContent` return
  focus to the element that opened them (a button, a table row, the trigger of the menu whose
  item opened them) — controlled `open` state is fine, no `DialogTrigger` needed. Call
  `event.preventDefault()` in your `onCloseAutoFocus` only to send focus elsewhere.
- `DataTable onRowClick`: the row is focusable and opens with Enter or Space (on the row
  itself, not on a button inside it), the selected row is `aria-current`, and screen readers
  hear "…, tekan Enter untuk membuka detail" after the cells (`rowActionLabel` to say more).
- Content that scrolls sideways (wide tables, code, formulas) must be keyboard reachable: the
  shared `Table` and `<Formula>` do it; for your own `overflow-x-auto` box spread
  `useScrollRegion(label, content)` (`@/shared/hooks/use-scroll-region`) on it.
- Full-page states: `EmptyState`, `ErrorState` and `ForbiddenState` take `titleAs` (`h1` when
  the state replaces the page — the page still has exactly one h1; `h2`/`h3` inside sections).
- Date ranges: `DateRangePicker` and `toIsoRange()` are end-inclusive — a picked end day lasts
  until the end of that local day (`inclusiveRange`); never add your own end-of-day fix.
- `StatCard unavailable={query.isError}`: a failed figure shows "—" and "Data belum tersedia",
  never a misleading 0.
- `CollisionRiskBadge` uses the collision ring colours (magenta, pink dashed), never the EWS
  red/amber; badge tints are opaque, so badges keep AA on selected/hovered rows.
- Small shared helpers: `CopyButton` (`@/shared/ui/copy-button`: icon button with tooltip, or
  a text button with `children`; check icon and "Disalin" feedback, optional `successMessage`
  toast, failure toast), `CopyText` (`@/shared/ui/copy-text`: a monospace value — topic, URL,
  command, JSON — in a keyboard-reachable scrolling box with a copy button; `multiline`,
  `showLabel`), `DateRangePicker label` (prefixes the trigger's name as hidden text, so
  the name contains the visible range — no `aria-label` wrappers), `YearSelect`
  (`@/shared/domain-ui/year-select`: labelled year picker, `autoLabel` adds an "automatic"
  entry reported as `null`), `CiiGradeBadge size="sm"…"xl"` (the A–E chip everywhere, also the
  headline grade), `gradeClassName(grade)` (`@/shared/theme/grade`: grade background with the
  text colour that passes AA), `useEmissionFormat()` (`@/shared/hooks/use-emission-format`: CII
  2 dp, rating 3 dp, Z, percentages, USD, dates), `useNow(ms)` (`@/shared/hooks/use-now`: a
  "now" that advances per interval, for stable time-window query keys), `nowMs()` /
  `currentYear()` (`@/shared/lib/clock`, keeps components pure), `useMethodName(serviceMethods?)`
  (`@/shared/methodology`).
- Files the services stream (CSV exports such as `GET /alerts/export.csv`,
  `/audit-logs.csv`, `/telemetry/vessels/:mmsi/readings.csv`, `Accept: text/csv` reports):
  `downloadServerFile(url, params, fallbackName)` (`@/shared/api/download`) goes through the
  shared axios instance (token, refresh, `ApiProblem` errors) and saves the file under the
  server's `Content-Disposition` name — do not page a list endpoint into a CSV in the browser
  when the service offers an export. Client-built CSVs keep `downloadCsv()`.
- First fuel formulas (`fuel.first_formula`): `checkFuelFormula`, `evaluateFuelFormula`,
  `previewFuelFormula` (`@/shared/lib/fuel-formula`) run the contracts grammar the fleet
  service validates with, and report the problem as a code (`issue.code`, `position`, `text`)
  for translated messages; never write a local parser.
- **Methodology (spec §17)**: put `<MethodInfo methodId="cii.attained_accumulation" />` next to every
  computed figure (CII attained/required/rating/grade, SEEMP recommendation, EWS status,
  CPA/TCPA, transhipment score, fuel method). Ids come from `docs/references/methods.json`;
  API responses carry `methodIds` / `methodId`. `<Formula latex>` scrolls inside its box (never
  widens the page) and becomes keyboard focusable when it scrolls.
- Styling: Tailwind utilities on the tokens (`bg-surface`, `bg-elevated`, `text-muted-foreground`,
  `border-border`, `text-primary`, `bg-success|warning|danger|info`, `bg-grade-a…e`,
  `chart-1…8`, `font-mono` for MMSI/coordinates/numbers). The semantic colours meet WCAG AA as
  text in both themes (on the background, surfaces and their own `/15` tint, and white text on
  the solid fill), so `text-warning`, `<Badge variant="warning">` and `<Alert variant>` are
  safe; do not lighten them with opacity (`text-warning/60`, `text-muted-foreground/80`) for
  text, and keep focus indicators at full strength (`ring-ring`, never `ring-ring/50`). No hard-coded hex colours
  except in deck.gl layers (use `SAFETY_COLORS`, `CII_GRADE_COLORS` from
  `@/shared/theme/tokens`). Charts: recharts with `var(--chart-n)` colours. Both themes must
  look right.
- Layout: grid and flex children that hold wide content (tables, code, formulas) need `min-w-0`
  (or `grid-cols-[minmax(0,1fr)]`); wide content scrolls in its own box (`overflow-x-auto`),
  never the page.
- Accessibility: exactly one `<h1>` per page (`PageHeader`, or `MapPageLayout` `title` on map
  pages), then `h2` for sections without skipping levels; labelled icon buttons; when a control
  has visible text its accessible name must contain that text (no `aria-label` that drops it —
  use `sr-only` text instead); keyboard reachable rows (`DataTable onRowClick`); `jsx-a11y` lint
  rules are errors and axe runs in e2e.

## 10. Tests

- Unit/component tests: `*.test.ts(x)` next to the code, run by `pnpm test` (vitest + jsdom).
- Helpers (`@/test/*`): `renderApp({ route, session: { roles, org } })` renders the real app
  router with a signed-in user (`session: null` = anonymous); `renderWithProviders(ui)` for a
  single component; `server.use(http.get('*/api/v2/...', () => HttpResponse.json(…)))` (MSW 2)
  to mock your endpoints — unknown `/api/v2/*` requests answer 404 problem details;
  `problemResponse(status, code, title?, extra?)` (`@/test/msw/problem`) answers RFC 9457
  problem details; `pushAlert(alert, kind)` (`@/test/realtime`) delivers an `alert:raised` /
  `alert:updated` push to the stream handlers without a socket;
  `makeAccessToken()` builds test tokens. Type MSW fixtures with the generated DTOs
  (`satisfies VesselDetailDto`) so contract changes fail the typecheck.
- Do not render `<MapView>` in jsdom (no WebGL): test layer factories (`createVesselLayers`
  style) and hooks' pure logic, and cover map pages in Playwright.
- Testing Library's `findBy*` wait up to 4 s (`src/test/setup.ts`): page tests render the real
  router with lazy pages, which is slower under a parallel full run.
- **E2E** (`pnpm test:e2e`; CI runs it): every `e2e/**/*.spec.ts` except the
  `*screenshots.spec.ts`, against the production build (`vite preview`) and the mock gateway.
  `e2e/roles.spec.ts` walks every role of spec §8.4 (super_admin, org_admin, fleet_manager,
  authority, viewer — `USERS` in `e2e/fixtures.ts`) through every sidebar entry and the palette:
  no 403, no in-app link to a route the role cannot open (`ROUTES`), no action the role lacks
  (`GATED_ACTIONS`), no console error, failed API call or missing translation. Add a row to
  `ROUTES` / `GATED_ACTIONS` there with a new route or action, and to `NAV` in
  `e2e/fixtures.ts` with a new sidebar entry.
  - Add `e2e/<feature>.spec.ts`; use `login(page, USERS.manager)`, `axeViolations(page)` and
    `navigationPaths(page)` from `e2e/fixtures.ts`. A test about a page rather than the sign-in
    starts with `resetAndSignIn(context, USERS.manager)` and `openPage(page, path)` (API sign-in,
    no form; `openPage` fails when the session was not restored).
  - A check over several pages is **one test per page** (a `for` loop around `test()`, not
    inside it; see `e2e/layout.spec.ts`): each page gets its own time budget and a retry repeats
    that page only. Independent tests like these may declare
    `test.describe.configure({ mode: 'parallel' })`: with the single worker it only lets a CI
    shard boundary fall between them.
  - Time budgets: the default timeout is 60 s × `E2E_TIMEOUT_FACTOR` (2 on CI, 1 locally); a
    test that needs more scales it (`test.slow()`, `testInfo.timeout * n`) instead of a fixed
    `test.setTimeout(ms)`.
  - CI runs the suite in 4 shards (`pnpm test:e2e --shard=N/4`), each with its own build and
    mock gateway: a spec must not rely on mock state another spec left (`resetMockGateway()` in
    `beforeEach`). `pnpm test:e2e --shard=2/4` runs one shard locally.
  - Mock endpoints and realtime events go in **`e2e/mock-server/routes/<feature>.mjs`** (one
    module per feature, named after the feature id, loaded automatically; reference:
    `e2e/mock-server/routes/README.md`, template `routes/_example.mjs`). Shapes follow the
    service's `openapi.json`. Use `page.route()` for failures and delays of a single test.
  - Automatic checks of every sidebar page: axe WCAG 2.1 A/AA in the dark and the light theme
    and at 390 px (`e2e/a11y.spec.ts`), exactly one h1 and no horizontal page scroll at 1280
    and 390 px (`e2e/layout.spec.ts`), no CSP violation under the image's policy
    (`e2e/csp.spec.ts`), one test per page. A page is covered as soon as it has a nav entry
    (and its `NAV` row: each sweep has a test that the sidebar and `NAV` agree); pages without one
    (details, dialogs, open drawers and popovers, error states) need a check in your spec —
    `e2e/ux.spec.ts` shows axe on an open drawer, a popover and an `ErrorState`.
- Screenshots (`pnpm screenshots`) run every `e2e/*screenshots.spec.ts` and refresh
  `docs/screenshots/*.png`; add yours to `docs/SCREENSHOTS.md` (gallery by menu section).
- Quality gates: `pnpm bundle:report` after `pnpm build` (initial load and per-page sizes; fails
  when MapLibre/deck.gl reach the initial load or a page without a map), `pnpm perf:map` (live
  map with 10 000 vessels: frame times while panning and heap, against a running build).

### Mock gateway modules (`e2e/mock-server/routes/<feature>.mjs`)

The mock gateway layers its routes: the **core** session endpoints (reserved), your
**feature** module, and the foundation **base** modules (`e2e/mock-server/base/*.mjs`: `GET /me`,
`/organizations`, `/vessels`, `/ais/latest`, `/ais/vessels/:mmsi/latest`, `/ais/stats`,
`/safety/vessels[/:mmsi]`, `/alerts/summary`). Declaring a base route's method and path in your
module **replaces** it (logged at start-up) — never edit `base/`. The same route in two feature
modules fails at start-up. A module exports any of `routes`, `realtime` (hooks on the mock
socket.io server at `/ws`, spec §9) and `reset`:

```js
// e2e/mock-server/routes/zones.mjs
import { MockHttpError, pageOf } from '../lib.mjs';

let zones = structuredClone(ZONES);

/** @type {import('../lib.mjs').MockRoute[]} */
export const routes = [
  {
    method: 'GET',
    path: '/api/v2/zones', // exact, `:param` segments (literals win) or a RegExp
    permission: 'zone:read', // 403 problem details without it
    handler: ({ url, send }) => send(200, pageOf(zones, url)), // { data, meta }
  },
  {
    method: 'DELETE',
    path: '/api/v2/zones/:id',
    permission: 'zone:write',
    handler: ({ params, send }) => {
      if (!zones.some((z) => z.id === params.id))
        throw new MockHttpError(404, 'ZONE_NOT_FOUND', 'Zone not found');
      zones = zones.filter((z) => z.id !== params.id);
      send(204);
    },
  },
];

/** @type {import('../lib.mjs').MockRealtimeHooks} */
export const realtime = {
  // rt.positions / rt.safetyStates / rt.alert / rt.cii / rt.emit (validated with contracts)
  subscribe: ({ mmsi, rt }) => rt.safetyStates([stateOf(mmsi)]), // after vessel:subscribe
};

export function reset() {
  zones = structuredClone(ZONES);
}
```

A module may also export **`events`**: consumers of platform events, keyed by contracts event
type, called with the payload (validated with the contracts schema) and `{ realtime }` when a
test publishes it — what a service does when NATS delivers the event:

```js
// e2e/mock-server/routes/alerts.mjs
export const events = {
  'alert.resolved.v1': (event, { realtime }) => consumeResolution(event, realtime),
};
```

```ts
// e2e/<feature>.spec.ts
expect(await publishMockEvent('alert.resolved.v1', resolution)).toEqual([
  { source: 'routes/alerts.mjs', result: { outcome: 'resolved', alertId } },
]);
```

Handlers get `{ url, params, claims, user, body(), send, problem, realtime }` (push
`alert:updated` from an acknowledge handler with `realtime.alert(alert, { kind: 'updated' })`).
`send(status, object)` answers JSON; a string body with a `Content-Type` header is sent as is
(CSV exports: `send(200, csv, { 'Content-Type': 'text/csv; charset=utf-8',
'Content-Disposition': 'attachment; filename="…"' })`).
In specs, `e2e/fixtures.ts` drives the mock: `resetMockGateway()` (in `beforeEach` when you
change mock data — one gateway serves the whole run), `waitForRealtimeRoom(/^tile:/)`,
`pushRealtime({ kind: 'positions' | 'safety:states' | 'alert' | 'cii:updated' | 'emit', … })`,
`realtimeConnections()`, `expectRealtimeConnected(page)`. Nothing streams on a timer in e2e
unless a module does it: push from the test for deterministic maps
(`MOCK_REALTIME_SIMULATE=true pnpm e2e:mock` moves the demo vessels for development).
**Faithful mocks.** `e2e/mock-server/conformance.test.mjs` (part of `pnpm test` where the service
checkouts are next to the app) starts the mock gateway, calls every documented GET of every
service's `openapi.json` that the mock serves (path parameters: the demo MMSI 525005223, the year,
or the first id of the path's list) and fails on a body that misses a required member, carries an
undocumented one, or has the wrong type or enum value. After `pnpm api:generate` brings new
fields, add them to your module's data; a new query parameter, pagination or problem code goes
into its handler as the service's README describes it.

The foundation specs rely on the base data and on the live map's `map-canvas` and
`vessel-count` test ids: keep them working when you override or rebuild those parts.

**Parallel runs** in one checkout: give each run its own ports, e.g.
`E2E_WEB_PORT=4273 E2E_MOCK_PORT=8887 pnpm test:e2e` (builds into `node_modules/.e2e/web-<port>`,
results in `test-results/<port>`). Ports already in use are an error, never silently reused
(`E2E_REUSE_SERVERS=true` to reuse on purpose).

## 11. Files you must NOT touch

`src/app/**`, `src/shared/**` (incl. `src/shared/api/generated/**` — regenerate instead),
`src/styles/**`, `src/test/**` (except adding fixtures in your PR with the foundation owner),
`src/main.tsx`, `index.html`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`,
`vite.config.ts`, `tsconfig*.json`, `eslint.config.js`, `.prettierrc`, `orval.config.ts`,
`scripts/**`, `playwright.config.ts`, `e2e/fixtures.ts`, `e2e/smoke.spec.ts`,
`e2e/a11y.spec.ts`, `e2e/layout.spec.ts`, `e2e/map.spec.ts`, `e2e/session.spec.ts`,
`e2e/screenshots.spec.ts`, `e2e/realtime.spec.ts`, `e2e/mock-server/server.mjs`,
`e2e/mock-server/lib.mjs`, `e2e/mock-server/realtime.mjs`, `e2e/mock-server/base/**`,
`e2e/mock-server/routes/README.md`, `e2e/mock-server/routes/_example.mjs`,
`Dockerfile`, `docker/**`, `.github/**`. Every dependency you plausibly need is installed
(deck.gl incl. aggregation/geo layers, terra-draw, recharts, react-table, react-virtual,
papaparse, react-dropzone, qrcode, katex, turf, date-fns, cmdk, vaul…).

ESLint enforces the isolation with the local rule `ais/boundaries`
(`scripts/eslint-boundaries.mjs`): a feature imports only its own folder and `@/shared/*` —
aliases (`@/features/other/…`, `@/app/…`) and relative paths (`../../other/…`, `../../../app/…`)
alike — and shared code never imports features or the app shell.

## 12. Definition of done

- [ ] Placeholder replaced; loading (skeleton), empty, error (`ErrorState`) and 403 states handled.
- [ ] Permissions on routes, nav entries and actions; tenant rules respected.
- [ ] id + en translations, contracts labels for domain values, units via `UnitValue`.
- [ ] `MethodInfo` next to computed figures; `DataAttribution` for weather data.
- [ ] Works in dark and light themes, at 390 px width (no page scroll), with keyboard only; one h1.
- [ ] Tests for lib/hooks/components; `e2e/<feature>.spec.ts` for the key flow, mock routes and
      realtime hooks in `e2e/mock-server/routes/<feature>.mjs`.
- [ ] `pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm test:e2e` pass
      (incl. axe in both themes).
