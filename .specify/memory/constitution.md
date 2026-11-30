# Supplier Portal Constitution

## Core Principles

### I. Supplier does the minimum; company handles the complexity
Supplier-facing UX stays simple: few clicks and fields, mobile-first, one obvious next action, plain language. Company users own receipt verification and GRN. Suppliers never confirm physical goods receipt.

### II. Cosmo-only external boundary
Portal’s only live external system is Cosmo OS. Shopify and ERP1/ERP2 sync into Cosmo; Portal does not call those providers for catalogue, photos, prices, OSF, stock snapshots, or purchase history. Use only documented Cosmo contracts (`cosmo-company-catalogue.v1`, `cosmo-osf-push.v1`, `cosmo-product-media.v1`, `cosmo-purchase-history.v1`). Do not invent provider APIs or treat Admin ERPNext/Shopify mock settings as product work.

### III. Deny-by-default authorization and tenant isolation
Never trust client-supplied `supplierId`, `companyId`, roles, or permissions. Enforce Auth0 session → internal `User` mapping and server guards. Cross-supplier access returns `NOT_FOUND`. Staff actions require explicit `StaffPermission` rows; ADMIN bypasses staff permission checks unless disabled.

### IV. Confirmed business rules are binding
Preserve Stage 5B/6A and delivery/receipt rules already in `docs/` and project skills: availability reserves, price agreement history, PO allocate/confirm/cancel invariants, delivery scheduling ≠ receiving, company-verified quantities only, immutable GRN. Do not invent unresolved decisions—stop and ask.

### V. Safe data and verified changes
Prefer Neon **development** only. No production writes, destructive DB resets, or migrations without explicit approval. Critical mutations run in Prisma transactions with idempotency, audit, and notification consistency. Prefer existing server actions and domain queries; never silently change business behavior during UI work. Run focused tests for changed code; typecheck/lint before handoff when feasible.

## Stack and boundaries

- Next.js App Router (follow root `AGENTS.md` and installed Next docs), TypeScript, Tailwind, Prisma, Neon, Auth0.
- Product references originate from authenticated Cosmo catalogue or OSF ingest—no manual catalogue inventing; ERP history is optional and must not gate valid OSF products.
- Phase 1 ends at immutable GRN; ERP stock posting remains manual unless a later phase is explicitly approved.
- Brand: Electric Green, Brilliant Black, White; supplier flows accessible and reduced-motion aware.

## Development workflow

1. Load matching skills under `.cursor/skills/` (`supplier-portal-architecture`, `auth-supplier-isolation`, `prisma-neon-safety`, `ui-ux-performance`, `feature-dev-qa`) and the docs they cite before coding.
2. For Spec Kit features: constitution → specify → (clarify) → plan → tasks → (analyze) → implement → converge.
3. Sensitive actions (hosted writes, migrations, credentials, live Cosmo/provider calls, production) need task-specific owner approval.
4. Keep `docs/project-status.md` updated after meaningful implementation or validation; distinguish local verification from hosted acceptance.

## Governance

- This constitution and confirmed docs/decisions supersede ad-hoc agent guesses. Unresolved items in `docs/decisions.md` / `docs/requirements.md` remain blocked until decided.
- Amendments require an explicit owner decision and an update here with version bump.
- Spec Kit artifacts under `.specify/` guide new work; they do not replace canonical domain docs in `docs/` for established purchasing rules.
- Do not commit secrets. Do not edit the Next.js-maintained block in root `AGENTS.md` except as Next regenerates it.

**Version**: 1.0.0 | **Ratified**: 2026-11-30 | **Last Amended**: 2026-11-30
