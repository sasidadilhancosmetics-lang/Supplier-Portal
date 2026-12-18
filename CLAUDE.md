# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Supplier Portal: a procurement portal for **one purchasing company and many suppliers**, built on Next.js 16 (App Router) + Auth0 + Prisma 7 + Neon Postgres. Portal's only live external system is **Cosmo OS** (the company's internal ERP/Shopify-facing system) — Portal does not call Shopify or ERPNext directly; everything flows through Cosmo's contracts.

Core product principle, binding on every feature: **Supplier does the minimum. Company handles the complexity.** Suppliers submit availability/prices, confirm orders, and schedule deliveries. They are **never** asked to confirm physical goods receipt — receipt verification and GRN issuance are company-only.

## Commands

```bash
npm run dev              # Next dev server (turbopack)
npm run build            # production build
npm test                 # vitest run (unit/authz/math tests)
npm run test:watch       # vitest watch
npm run test:e2e         # playwright (needs E2E_SUPPLIER_EMAIL/PASSWORD, see .env.example)
npm run lint             # eslint
npm run typecheck        # tsc --noEmit
npm run db:validate      # prisma validate
npm run db:generate      # prisma generate (also runs on postinstall)
npm run db:migrate:status
npm run db:migrate:deploy
```

Run a single test file: `npx vitest run src/lib/orders/allocate.authz.test.ts`. Neon-integration tests (`*.concurrency.integration.test.ts`) are gated by `RUN_DB_INTEGRATION=1` and talk to a real development database — don't run them unless that env/DB is actually available.

Standard QA gate for any non-trivial change: `npm run typecheck`, plus `npm test` / lint / build when feasible (see `.cursor/skills/feature-dev-qa`).

## Database / Neon safety (hard rules)

- **Neon development only**, never production, unless the user explicitly says otherwise for a specific task.
- Never run destructive resets (`migrate reset`, drop/truncate business tables) without explicit user order.
- If a schema change is needed: prepare the migration plan/diff (see `prisma/proposed/<feature>/` for the established pattern — `schema.diff`, `migration.sql`, `rollback.sql`, a rehearsal report) and **stop for explicit approval** before applying to any real database.
- Prisma Client (`src/lib/db.ts`) uses the **pooled** `DATABASE_URL` via `@prisma/adapter-neon` over WebSockets — do not switch it to `poolQueryViaFetch`/HTTP mode; interactive `$transaction` (OSF ingest, allocate, confirm, …) requires WS sessions. Prisma Migrate (`prisma.config.ts`) uses the **unpooled** `DATABASE_URL_UNPOOLED`/`DIRECT_DATABASE_URL`.
- Generated Prisma client lives at `src/generated/prisma/` (import from `@/generated/prisma/client`), not `@prisma/client`.
- For allocate/confirm/cancel-style mutations: one Prisma transaction covering the business write + audit + notifications; lock order `requirement items → offers → purchase order` (sorted ids); idempotency via client UUID scoped by actor+operation+payload hash; never silently clamp a quantity release to zero — fail and roll back instead.

## Auth & tenant isolation (hard rules)

Identity resolution: Auth0 session → `ExternalIdentity` → internal `User` row (no email-only linking). Three roles: `ADMIN`, `STAFF`, `SUPPLIER`.

- Never trust a client-supplied `supplierId`/`companyId`/permission claim. Always derive scope from the **session**.
- Cross-supplier access must return `NOT_FOUND`, never `FORBIDDEN` (don't leak existence).
- STAFF authorization comes from `StaffPermission` rows; `ADMIN` bypasses by default in `requireStaffPermission`/`requireStaffPermissions` unless `adminBypass: false` is passed.
- Use the guards in `src/lib/auth/guards.ts` rather than hand-rolled checks:
  - Server actions / route handlers (throw `AuthorizationError`): `requireAuthenticatedUser`, `requireAdmin`, `requireStaffPermission(s)`, `requireSupplier`, `requireSupplierOwnership`.
  - Page components (redirect/`notFound()` instead of throwing): the `*Page` variants, e.g. `requireAdminPage`, `requireStaffAreaPage`, `requireSupplierPage`.
  - `requireSupplier()` additionally requires the `Supplier` row to be `ACTIVE`; `requireSupplierIdentity()` does not (used for registration-status UX).
- Authorization lives in application code (guards/services), not just UI hiding — keep list/filter helpers on the same ACL as their primary loader.
- Any new confirm/cancel/allocate/distribute/availability mutation needs authz unit tests for allow, deny, and cross-supplier isolation (pattern: `*.authz.test.ts` beside the implementation).

## Domain architecture

Everything under `src/app/{admin,staff,supplier}` is role-scoped Next.js routes; `src/lib/<domain>` holds the server actions, queries, and domain logic those routes call — **prefer reusing an existing server action/domain query over reimplementing business rules in a page/component.**

Data flow for purchasing: `Requirement`/`RequirementItem` (company need) → `SupplierRequest`/`RequestItem` (sent to a supplier) → `AvailabilityOffer` (supplier response, drives `PriceQuote`/`PriceAgreement` negotiation) → `PurchaseOrder`/`OrderItem` (allocated from offers) → `Delivery`/`DeliveryItem` (scheduling) → `Grn`/`GrnItem` (company-verified receipt). A parallel, newer path (`ProductOffer`/`ProductOfferItem`/`ProductOfferMedia`) lets a supplier proactively offer catalogue or new items instead of responding to a request.

Products are never created manually by Admin/Staff/Supplier. The only sources of truth are:
- **OSF (Open Stock Feed) board**: `OsfImport`/`OsfImportLine` → `OsfWorkingItem` is the live reorder board at `/staff/osf`, rebuilt from Cosmo's `cosmo-osf-push.v1` pushes (filtered to reorder-positive lines). This board — not the full catalogue — is the purchasing working set and the only place Staff/Admin browse/order items from (`/staff/products` and friends redirect here).
- **Standing company catalogue**: `CompanyCatalogueItem` imported from Cosmo (`cosmo-company-catalogue.v1`), private to Admin (company prices: Standard Selling, OGF, GCC, Discount, Compare-at).
- **Supplier catalogue visibility**: a supplier sees an item only via `SupplierBrand`/`SupplierCatalogueBrandAccess` (Admin-granted or Admin-approved request) combined with `SupplierCatalogueSkuExclusion`. Supplier-entered prices live in `SupplierCataloguePriceRevision`, which is append/supersede and **immutable** once written — never mutate a past revision.
- **Photos**: `ProductCatalogueMedia`, enriched from Cosmo's stored Shopify mapping — Portal never calls Shopify directly.

Business rules that are *confirmed* and must not be weakened without an explicit decision (full detail in `.cursor/skills/supplier-portal-architecture/SKILL.md` and the linked `docs/*.md`):
- Positive availability submit → `SUBMITTED` + a 7×24h UTC reserve from `reservedAt`; a live `SUBMITTED` update does **not** reset/extend the reserve. Only `EXPIRED`/`CANCELLED`/`NOT_AVAILABLE`/a fresh positive submit restarts the clock.
- PO line `unitPrice` snapshots are immutable after allocate.
- Order confirm/cancel are supplier-only, scoped by session `supplierId`; cancel releases `quantityOrderedActive` exactly and must reject (not clamp) if the release would go negative; active delivery holds block cancel; no auto-reallocation.
- **Scheduling a delivery is not receiving it.** Only company-verified quantities (`quantityVerifiedReceived`) count; capacity holds consider `SCHEDULED`/legacy `SUBMITTED` but not `SUPERSEDED`/verified/rejected. GRN, once issued, is immutable — there is no defined correction process.
- Treat anything listed as "Unresolved" in that skill doc (e.g. repeated-cancellation handling, GRN correction, performance-exception approval) as blocked — stop and ask rather than inventing behavior.

## Project-specific skills (`.cursor/skills/`, mirrored for Cursor but equally applicable here)

Read the relevant one(s) before touching that area — they point to the canonical `docs/*.md` and encode rules not visible from code alone:
- `supplier-portal-architecture` — business rules/stages above.
- `prisma-neon-safety` — migration/transaction/invariant rules above.
- `auth-supplier-isolation` — authz rules above.
- `feature-dev-qa` — implementation loop, required test coverage per mutation type, cache-components rule below.
- `ui-ux-performance` — supplier UX must stay low-friction/mobile-first; company UX owns complexity.

`docs/project-status.md` is a running log of what's been implemented/verified and what's still pending approval (migrations, hosted deploys, credentials) — check it before assuming a feature or migration is live. `AGENTS.md` at repo root is regenerated by `next dev` (the Next.js-version-specific block) plus hand-maintained project rules below it — don't edit the generated block, and don't duplicate its content here.

## Conventions worth knowing

- No semicolons in TypeScript/TSX (matches existing style). Tailwind via `className`/`cn()`, not `class:`. Event handlers prefixed `handle*`.
- With `cacheComponents: true` in `next.config.ts`, do **not** export `runtime` (including `runtime = "nodejs"`) on route segments — Node is already the default; remove a redundant export rather than disabling `cacheComponents`.
- `read-excel-file` (OSF xlsx parsing) is kept out of the client/RSC bundle via `serverExternalPackages` — don't import it outside server-only code paths.
- Test placement: authz/domain tests as `*.authz.test.ts`; Neon concurrency tests as `*.concurrency.integration.test.ts` (gated by `RUN_DB_INTEGRATION=1`); pure math/label helpers tested beside their implementation file.
- Several `tmp-*` directories and `.local/` at repo root are scratch/rehearsal artifacts from past migration work — not part of the app; don't treat them as source.
