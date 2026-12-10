# OSF-driven Portal ordering board

Cosmo OSF is the source of truth for items to order (SKU, brand, priority, ROP, reorder qty, stock). Portal receives durable Cosmo pushes and exposes a Staff **OSF board** that replaces Cosmo zip/WhatsApp allocation for Supplier Portal companies.

## Product model

- **Cosmo → Portal push:** Prefer Cosmo **Send to Supplier Portal** with the existing `SUPPLIER_PORTAL_INTEGRATION_TOKEN`. Send pushes the **full filtered OSF set** (including zero TOTAL ORDER QTY) and **omits discontinued SKUs** (`isDiscontinuedForOsf`: Discontinue on every ERP that has a priority, or DISCONTINUE item status when both priorities are blank). **Total Stock / Total ROP** on the board use the same Cosmo workbook math as Generate OSF (sum warehouse bins; missing bin → 0). Each Send upserts board rows (stock, ROP, reorder qty, ERP1/ERP2 priority from Cosmo Product Item at send time). ERP priority does **not** stream live — re-Send (or re-upload xlsx) after Cosmo refreshes Product Priority from ERP. Optional durable `cosmo-osf-working-set.v1` remains for always-on sync later. OSF is the item source of truth. One-hour catalogue credential is fallback only.
- **Manual OSF .xlsx upload (workaround):** Staff with `SEND_SUPPLIER_REQUEST` can upload Cosmo’s OSF workbook on `/staff/osf-imports`. Rows upsert `OsfWorkingItem`, create/link Brand+Product, then redirect to the OSF board for allocate → supplier request → PO without Cosmo Vercel. Priority filter is a dropdown of OSF statuses (`Top`, `Low`, `Newly added`, `Discontinue`). Cosmo Send chunk imports on that page are a **read-only log** (no Open review) when they created no brand drafts — purchasing stays on `/staff/osf`.
- **OSF board** (`/staff/osf`): the company product working set for Admin and Staff (no separate Products tab). Filter brand, OSF priority (dropdown), search, stock, ROP coverage % (`stockOnHand / ROP` at or below threshold), with **Clear filters**. Default **All priorities** hides discontinued SKUs; choose **Discontinue** to list them. Show photos and company prices from the standing catalogue when present. Per-item **Purchase history** opens Cosmo ERP invoice history for that SKU (`/staff/osf/purchase-history/[sku]`). Spreadsheet upload lives on OSF Imports. **Sync board** rebuilds rows from the latest Cosmo Send payload(s) already in Portal (does not call ERP). Fresh ERP stock/priority still require Cosmo Generate → **Send to Supplier Portal**. Brand grants and supplier price review stay under Admin → Suppliers.
- **Board card:** **Supplier** opens a floating brand-allowed supplier menu over the card (card layout unchanged). Eligibility: ACTIVE + `supportsAllBrands` or `SupplierBrand` (same as distribute). Tap a supplier → qty popup → **Add to bucket** puts the item in the bucket with that supplier and qty. Card **ADD** still works without a supplier (choose supplier later in the bucket). Bottom-right bucket icon opens the full page. When any open supplier request already exists for that product (`NEW` / `PARTIALLY_RESPONDED` / `RESPONDED`, any supplier), the card and bucket show a **Request open** badge. The badge is informational only — staff may still send another request for the same item.
- **Open-request indicator:** Matched by linked `productId` on the current board page (and bucket hydrate). Closed/cancelled requests do not badge. No send block and no DB uniqueness on open requests per product.
- **Request bucket** (`/staff/osf/bucket`): horizontal cards (photo, name, reorder/ROP/stock, **Select Supplier** toggle → brand-allowed list, chosen supplier|qty on the right). Apply-to-all uses the same Select Supplier control (intersection across item brands). Qty popup then **Send requests** via existing `sendOsfBoardRequests` (max 100 allocation rows). Bucket uses browser `localStorage` until Send or Clear. Board send defaults `responseDeadline` to **7×24h UTC** when none is supplied (manual distribute deadline remains optional). One Send click tags all brand requirements with the same `boardSendBatch:{id}` note so the supplier inbox shows **one request card** (items listed inside the batch page), even though brand-scoped `SupplierRequest` rows remain in the database. Older board sends without that note are still grouped in the supplier inbox by shared send time (10s window) when titles start with `OSF board`.
- **Suppliers:** brand grants + own catalogue prices (no company prices). Availability defaults to the latest catalogue unit price when present; supplier may change it.
- **Admin:** assign brands; link registered Portal suppliers to Cosmo suppliers (directory dropdown); review supplier item prices.
- **Cosmo supplier directory:** Cosmo Settings → Suppliers → **Push to Supplier Portal** upserts `CosmoSupplierDirectoryEntry`. That does not create Portal accounts. After self-registration / approval, Admin opens the registered supplier and selects the matching Cosmo supplier so `externalId` + `cosmoSupplierCode` identify one person.

## Live sync (Sync board)

**Sync board** posts to Cosmo `POST /api/integrations/supplier-portal/v1/osf-refresh`. Cosmo answers `202`, reads live ERP stock, and pushes the full OSF set back as `cosmo-osf-push.v1`; the board polls for up to 10 minutes. Without configuration the button falls back to rebuilding from the last stored send.

Setup (one secret, 32-256 characters of `A-Z a-z 0-9 _ -`):

- Portal env `PORTAL_COSMO_OSF_REFRESH_JSON`: `{"<portal companyId>":{"origin":"https://<cosmo host>","token":"<secret>"}}`
- Cosmo env `SUPPLIER_PORTAL_OSF_REFRESH_BINDINGS_JSON`: `{"<portal companyId>":{"purpose":"osf:refresh","companyId":"<cosmo companyId>","tokenHash":"<sha256 hex of secret>","expiresAt":"<ISO date-time>"}}`

## Contracts

| Purpose | Contract | Notes |
|---------|----------|--------|
| OSF working set | `cosmo-osf-working-set.v1` | Upsert by company+SKU; updates board rows |
| OSF push (board refresh) | `cosmo-osf-push.v1` | One-shot Cosmo Send → `OsfImport` + board upsert; does **not** create Draft Requirements (allocate from `/staff/osf` instead) |
| Catalogue | `cosmo-company-catalogue.v1` | Prices, photos, optional Admin stock |

Durable inbound credentials use `expiresAt = null` (rotatable). Short-lived credentials remain available as fallback.

## ROP coverage filter

Reuse `stockCoverage` / `isBelowCoverage` from [`src/lib/osf-imports/stock-coverage.ts`](../src/lib/osf-imports/stock-coverage.ts). Example: threshold `30` keeps items where stock is at or below 30% of ROP.

## Sync health

`CosmoSyncState` per company+purpose stores last success/attempt, item count, and optional checkpoint. Integrations leads with this status.

## Hosted rollout

Cosmo unattended schedule and live durable credentials require separate approval. Local publisher/receiver code may land before hosted activation.
