# Standing company catalogue

The company catalogue is separate from purchasing requirements. A catalogue import stores Cosmo product identity, company prices, optional stock snapshot and an optional Shopify photo. It creates no requirement, supplier request or purchase order. Portal receives catalogue data only from Cosmo; Shopify and ERP remain Cosmo upstream feeds.

## Locked product defaults

- **One Portal tenant:** Cosmetics.lk keeps a single Portal company. The Admin catalogue UI is flat **Brands → Items** with no company picker.
- **Deduped SKUs:** Cosmo dedupes across ERP locations before send (preferred location when a SKU appears in several places). Portal stores one catalogue row per SKU.
- **Stock:** Optional Cosmo stock on catalogue items is **Admin-only** and **display-only**. Suppliers never see stock. Purchasing stock/ROP for “items to order” comes from the **OSF working set** (see [osf-portal-board.md](osf-portal-board.md)).
- **OSF stays separate:** Standing catalogue is identity, prices, photos and optional Admin stock. OSF working-set sync drives the Staff ordering board; one-shot OSF Draft imports remain supported. Do not merge OSF Draft into the standing catalogue.
- **Manual catalogue credential:** One-hour JSON import is a **fallback** only. Prefer durable Cosmo push sync.

## Admin and supplier access

- There is **no Products tab**. Company items for purchasing are browsed on the [OSF board](osf-portal-board.md) (`/staff/osf`). Standing catalogue data (identity, company prices, photos, optional Admin stock) still ingests from Cosmo and feeds the board / supplier catalogue; `/staff/products` redirects to the OSF board. Admin assigns brands and reviews supplier prices under each supplier’s **Manage catalogue brand access** page.
- **Owner decision (3 December 2026):** Admin manages brand access on the supplier profile Brands section. `supportsAllBrands` or selected `SupplierBrand` rows control **both** purchase-request matching and supplier Catalogue item/photo visibility. Approving a supplier catalogue-brand request remains a secondary path (`SupplierCatalogueBrandAccess` APPROVED).
- Admin reviews **that supplier’s** item prices under **Review supplier prices** (not company prices).
- An active supplier can still request a brand from **Catalogue → Manage catalogue brands**.
- Supplier catalogue lists **active company products** for brands the supplier is allowed (All brands / SupplierBrand / APPROVED grant). It does **not** require a prior Cosmo `CompanyCatalogueItem` row. Company prices and Admin stock stay Admin-only. Approved photos and the supplier’s own price revisions apply; SKU exclusions still apply.

## Continue Cosmo contracts (not Portal provider integrations)

Keep Portal work on these Cosmo paths only:

- Standing catalogue ingest (`cosmo-company-catalogue.v1`)
- OSF requirement ingest (`cosmo-osf-push.v1`, push still gated until approved)
- Product media refresh (`cosmo-product-media.v1`)
- Optional purchase history (`cosmo-purchase-history.v1`)

Do not add Portal ERPNext or Shopify clients for the same data. Cosmo owns Shopify webhooks, ERP item/price/stock sync and any unattended catalogue publisher.

## Cosmo import contract

Send a JSON snapshot to `POST /api/integrations/cosmo/v1/company-catalogue` with `X-Contract-Version: cosmo-company-catalogue.v1` and a bearer credential scoped to `COMPANY_CATALOGUE`. The credential binds one Cosmo company to one Portal company. OSF credentials keep their existing `OSF_REQUIREMENTS` scope.

The payload contains `contractVersion`, `cosmoCompanyId`, UTC `observedAt` and one to 50 `items`. Each item has the exact `cosmoProductItemId`, `sku`, product `name`, `brand` and a `prices` object. Price keys are `standard`, `ogf`, `gcc`, `discount` and `compareAt`. Supply amounts as LKR decimal strings. Omit unavailable fields or send null. Supply the active promotional price as `discount` and keep the comparison amount under `compareAt`. Do not infer a promotion from inventory or OSF reorder quantities.

An optional `stock` object may include `onHand` as a non-negative decimal string (Cosmo’s aggregated or preferred-location snapshot) and optional `observedAt` (UTC). Omit `stock` when unknown. Portal stores it for Admin display only; equal or older catalogue snapshots do not overwrite newer stock or prices.

An optional `photo` contains the Cosmo `locationId`, `storeHostname`, numeric `shopifyProductId` and `shopifyVariantId` as strings, and `imageUrl` on the Shopify CDN. New photo mappings can be stored during import. The existing Cosmo media refresh handles later changes and reviews. Equal or older snapshots do not overwrite newer catalogue prices.

## Rollout

### One-time transfer

An Admin can export the catalogue from Cosmo **Product Items → Export Supplier Portal catalogue**. Cosmo pages through active items across the signed-in company. If a SKU is present at several locations, an explicitly selected location supplies the preferred record. Cosmo flags conflicting or incomplete entries for review and leaves them out of the export. Cosmo supplies its stored Standard Selling amount and separate available OGF, GCC, discount and compare-at fields.

Keep the exported JSON in a protected local location because it contains company prices. Preview it with `node scripts/import-cosmo-catalogue.mjs --file <export>`. Preview validates the source, SKU uniqueness and completion of the export without calling Portal.

For the approved development import, generate a one-hour catalogue credential in **Integrations → Cosmo catalogue import**. Place it in a protected file and set `COSMO_CATALOGUE_IMPORT_TOKEN_FILE` to that file's path. Run the same command with `--send`. The sender targets the existing Supplier Portal development site, posts bounded batches and stops on failure. The same export can be replayed after review. Integrations shows the imported item count and latest accepted snapshot.

For the two-item development pilot, verify `ANU03_1` and `ORD002_1` in the Cosmetics.lk location. Cosmo's authenticated Product Items response supplies the SKU, item ID, vendor, variant and photo. Cosmo's authenticated OSF Profiles response includes the OGF amount for a SKU. Preserve a Standard Selling amount and a promotional amount as independent fields when the source identifies both. Collect GCC from the corresponding price-list record when available. The two catalogue items can be submitted without any OSF reorder or requirement data.

The migration adds empty catalogue product and supplier grant tables. Existing OSF and purchasing records keep their current workflow. Existing procurement brand selections need explicit Admin catalogue approval before granting access to standing catalogue products. Applying the migration, deploying Portal and sending the first real snapshot require separate approval.

### Automatic sync design

**Cosmo is the only catalogue source for Portal.** Shopify supplies Cosmo with product/variant mapping, images, inventory quantity and compare-at prices. ERP1 and ERP2 supply Cosmo with mapped items and price-list data (Standard Selling, OGF, GCC). Cosmo owns company, brand and location mapping and keeps each price field explicit. Portal does not connect to Shopify or ERPNext for catalogue data.

A dedicated company-bound Cosmo publisher should send authenticated catalogue batches to Portal. First load the catalogue, then send changes to items, photos, prices and optional stock from Cosmo’s source records. A resumed run should use a durable checkpoint and preserve the original timestamps when retrying. Use a periodic reconciliation to find missed changes. Handle source deactivation explicitly and preserve purchasing history, supplier brand grants and supplier price revisions. Track last successful sync and unresolved SKU conflicts on Integrations (Cosmo catalogue status).

Cosmo’s Shopify webhook and ERP sync handlers exist in Cosmo source. Verify their hosted configuration and refresh cadence in Cosmo before enabling automated Portal sync. The existing Portal catalogue receiver, one-time Cosmo export (including preferred-location SKU dedupe and optional `stock.onHand` from Cosmo `inventoryQuantity`) and Portal status page are available. The unattended Cosmo sender, upstream freshness checks and scheduling are still pending. Live Cosmo credentials, scheduled execution and hosted rollout require approval.

### Sync rollout gates (approval required per step)

1. Apply prepared Neon development migration `20261130160000_catalogue_admin_stock` when approved (adds Admin stock columns). Do not apply to production without a separate approval.
2. Deploy Portal with Brands → Items Admin UX, supplier price review and stock-aware ingest.
3. Issue a short-lived `COMPANY_CATALOGUE` credential bound to the verified Cosmo ↔ Portal companies.
4. Run Cosmo **Export Supplier Portal catalogue** (preferred location) and `node scripts/import-cosmo-catalogue.mjs --file <export>` preview, then `--send` only after preview PASS.
5. Verify Admin Brands → Items, multi-price + stock (when present), and supplier grant/price isolation.
6. Only then approve Cosmo unattended publisher work (checkpoint + reconcile). Keep Portal Cosmo-only.
