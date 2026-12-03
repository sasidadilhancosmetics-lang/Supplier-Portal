# Supplier Portal performance

Updated 3 December 2026. Local code fixes do not change Neon or Vercel settings.

## Why Cosmo feels faster than Portal sidebar tabs

Cosmo OS is mostly **integration / webhook / admin UI** traffic; many screens keep client state and feel SPA-like. Supplier Portal sidebar tabs are **full App Router server navigations**: Auth0 session → Neon identity → page queries on every click. That is why tab-to-tab can land around ~2s even after query trim — Cosmo webhook log volume is unrelated.

| Cause | Symptom | Status |
|---|---|---|
| Neon scale-to-zero cold wake | First click after idle takes seconds; later navigations faster | Environmental — see below |
| Auth0 → Neon identity on every nav | Every authenticated page waits on session + identity | Memoized per request; irreducible across requests |
| No immediate loading UI | Sidebar click freezes on old page until RSC returns | Area layouts Suspense-wrap auth gates so the sidebar stays while `RouteLoading` / `loading.tsx` stream content |
| Layout `await` auth + `instant = false` | Whole destination blocked before any fallback | Removed top-level layout blocking; auth runs inside Suspense |
| Sidebar `prefetch={false}` always | Every tab is a cold RSC fetch | Hover/focus/touch warms that one destination only |
| Header waited on unread COUNT | Shell blocked on notification query | Unread badges stream after nav shell |
| Over-fetching dashboards | `/admin` and `/staff` loaded unused KPI/audit/recent payloads | Fixed locally (alerts + OSF analytics only) |
| Unbounded / deep list queries | Supplier requests nested every offer; deliveries holds N+1 | Slimmed / batched locally |
| OSF board `COUNT(*)` + brand EXISTS | Full filtered count on every page | Replaced with `PAGE_SIZE+1` hasMore; brands via distinct join |
| Duplicate supplier ACTIVE lookups | Layout + `requireSupplier` + nested helpers | `React.cache` shared `loadSupplierAccount` |
| Content Link prefetch | Prefetch storms against Auth0/Neon pages | Dashboards/OSF/catalogue pagination stay `prefetch={false}` |
| Per-row Dialog islands | Product photos hydrated Base UI Dialog per card | Thumbs open CDN image in a new tab |

## Measure locally

Set `PERF_LOG=1` (or use `NODE_ENV=development`) and watch the server console:

```text
[perf] getAdminDashboard 842ms
[perf] getStaffDashboard 610ms
[perf] listOsfBoard 320ms
[perf] getSupplierDashboard 450ms
```

Compare a cold Neon wake (first request after idle) vs warm repeats. Large first/next gaps point at Neon, not page SQL.

## Neon wake (ops — needs owner approval)

Portal uses Neon pooled `DATABASE_URL` with the Prisma Neon WebSocket adapter. `poolQueryViaFetch` stays **off** because interactive `$transaction` (OSF ingest, allocate, confirm) requires WS sessions.

Cold-start options (do **not** change without explicit approval):

1. Raise compute min or disable scale-to-zero on the **development** branch endpoint (Neon console / plan limits).
2. Keep scale-to-zero and accept first-hit latency after idle.
3. Do not enable HTTP fetch pooling for Prisma without a separate txn-safe design.

## Prepared DB index (not applied)

Migration folder: `prisma/migrations/20261203090000_osf_board_sort_index/`

```sql
CREATE INDEX IF NOT EXISTS "OsfWorkingItem_board_sort_idx"
ON "OsfWorkingItem" ("companyId", "brandName", "name", "sku");
```

Schema already declares the index. **Do not run `prisma migrate` on hosted Neon until the owner approves** this development migration.

## Related code

- Timing: `src/lib/perf/server-timing.ts`
- Supplier account cache: `src/lib/auth/supplier-account.ts`
- Dashboard loaders: `src/lib/dashboards/queries.ts`
- OSF board: `src/lib/osf-board/queries.ts`
