# Product master & requirement management (Stage 5A)

## Scope

- Product master (provisional development products)
- Manual draft requirements, item editing, confirmation
- Service boundary for Cosmo OS OSF → draft requirement flow (live Cosmo ingest contracts documented in architecture)

**Not in 5A:** supplier request distribution, availability, POs, deliveries, inventing ERP-linked products. Portal does not call ERPNext or Shopify directly.

## Permissions (provisional catalog)

| Action | Permission | Notes |
| --- | --- | --- |
| Product list/create/edit | `MANAGE_PRODUCTS` | ADMIN bypasses |
| Brand create (dev helper) | `MANAGE_BRANDS` | ADMIN bypasses |
| Requirement list/view | `MANAGE_REQUIREMENTS` or `CONFIRM_REQUIREMENT` or `SEND_SUPPLIER_REQUEST` | ADMIN bypasses |
| Requirement draft/edit | `MANAGE_REQUIREMENTS` | Split in Stage 5B |
| Requirement confirm | `CONFIRM_REQUIREMENT` | ADMIN bypasses |

SUPPLIER users cannot access `/staff/*` (layout + action guards).

## Routes

| Path | Purpose |
| --- | --- |
| `/staff/osf` | Staff ordering working set (primary product browse / allocate) |
| `/staff/products` | **Admin catalogue** (company prices / brands). Staff redirects to `/staff/osf` |
| `/staff/products/new` | Manual create unavailable — redirects (Admin → catalogue, Staff → OSF) |
| `/staff/products/[id]` | **Admin** catalogue item edit; Staff redirects to `/staff/osf` |
| `/staff/products/[id]/prices` | Price comparison (Staff + Admin; linked from requests/offers) |
| `/staff/requirements` | List/filter requirements |
| `/staff/requirements/new` | Create empty draft |
| `/staff/requirements/[id]` | Edit draft items / confirm / read-only confirmed |

Admin hub links into the staff routes (ADMIN bypasses staff permissions).

## Product rules

- Manual create always sets `masterStatus = PROVISIONAL`, `erpItemId = null`, `cosmoItemId = null`.
- Edits never promote to `ERP_LINKED` or invent ERP identifiers.
- Display distinguishes Provisional vs ERP linked.
- `companyId` from authenticated user only.

## Requirement rules

- Quantities must be `> 0`.
- Products on a requirement must belong to the requirement’s brand and company.
- Duplicate products on one requirement are rejected.
- Only `DRAFT` can be edited; confirmed is read-only in 5A.
- Confirm requires ≥1 item; concurrent confirms use `updateMany` status claim (`ALREADY_CONFIRMED` on race).
- Confirmation is audited (`REQUIREMENT_CONFIRMED`).

## Cosmo OS integration (current)

Standing flow:

`Cosmo OS → authenticated Portal ingest → Draft Requirement → Staff Review → Confirm`

Stage 5A draft helpers remain the shared draft creator. Live Cosmo OSF ingest, standing catalogue, product media and purchase history use documented Cosmo contracts only (`cosmo-osf-push.v1`, `cosmo-company-catalogue.v1`, `cosmo-product-media.v1`, `cosmo-purchase-history.v1`). See [architecture.md](architecture.md) and [company-catalogue.md](company-catalogue.md).

Portal does not integrate with ERPNext or Shopify directly; those systems feed Cosmo.

## Schema

No migration for Stage 5A. Uses existing `Product`, `Brand`, `Requirement`, `RequirementItem`, `OsfImport`, `AuditLog`.

## Manual E2E (development)

1. As ADMIN, open `/staff/products` for Cosmo catalogue browse (prices / brands); ordering uses `/staff/osf`
2. Open `/staff/requirements/new` → create draft → add products/quantities → confirm
3. Confirm again → already confirmed (idempotent UI/server)
4. As STAFF, `/staff/products` redirects to `/staff/osf`; SUPPLIER cannot access `/staff/*`
5. As STAFF without `CONFIRM_REQUIREMENT` / `MANAGE_PRODUCTS` grants, actions fail closed

## Unresolved decisions

- Final StaffPermission catalog (whether draft prep should be a separate code)
- When/how `PROVISIONAL` → `ERP_LINKED` promotion happens (Cosmo-sourced catalogue is the standing product path)
- Phase 1 source of ERP-linked identifiers beyond Cosmo-provided mappings
