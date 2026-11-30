# Standing company catalogue

The company catalogue is separate from purchasing requirements. A catalogue import stores Cosmo product identity, company prices and an optional Shopify photo. It creates no requirement, supplier request or purchase order.

## Admin and supplier access

- **Products** shows the company catalogue for Admin with a brand filter and all supplied prices. Standard Selling, OGF, GCC, Discount and Compare-at appear separately when present. Catalogue items originate in Cosmo imports.
- Admin assigns and reviews catalogue brands from each supplier's **Manage catalogue brand access** page.
- An active supplier can request a brand from **Catalogue → Manage catalogue brands**. Approved grants allow the supplier to view its products and edit their own prices. Pending requests, existing procurement brand selections and All Brands confer no standing catalogue access.
- Supplier catalogue reads project product details, approved photos and the requesting supplier's latest price. They exclude company prices. Existing SKU exclusions and supplier price revisions still apply.

## Cosmo import contract

Send a JSON snapshot to `POST /api/integrations/cosmo/v1/company-catalogue` with `X-Contract-Version: cosmo-company-catalogue.v1` and a bearer credential scoped to `COMPANY_CATALOGUE`. The credential binds one Cosmo company to one Portal company. OSF credentials keep their existing `OSF_REQUIREMENTS` scope.

The payload contains `contractVersion`, `cosmoCompanyId`, UTC `observedAt` and one to 50 `items`. Each item has the exact `cosmoProductItemId`, `sku`, product `name`, `brand` and a `prices` object. Price keys are `standard`, `ogf`, `gcc`, `discount` and `compareAt`. Supply amounts as LKR decimal strings. Omit unavailable fields or send null. Supply the active promotional price as `discount` and keep the comparison amount under `compareAt`. Do not infer a promotion from inventory or OSF reorder quantities.

An optional `photo` contains the Cosmo `locationId`, `storeHostname`, numeric `shopifyProductId` and `shopifyVariantId` as strings, and `imageUrl` on the Shopify CDN. New photo mappings can be stored during import. The existing Cosmo media refresh handles later changes and reviews. Equal or older snapshots do not overwrite newer catalogue prices.

## Rollout

An Admin can export the catalogue from Cosmo **Product Items → Export Supplier Portal catalogue**. Cosmo pages through active items across the signed-in company. If a SKU is present at several locations, an explicitly selected location supplies the preferred record. Cosmo flags conflicting or incomplete entries for review and leaves them out of the export. Cosmo supplies its stored Standard Selling amount and separate available OGF, GCC, discount and compare-at fields.

Keep the exported JSON in a protected local location because it contains company prices. Preview it with `node scripts/import-cosmo-catalogue.mjs --file <export>`. Preview validates the source, SKU uniqueness and completion of the export without calling Portal.

For the approved development import, generate a one-hour catalogue credential in **Integrations → Cosmo catalogue import**. Place it in a protected file and set `COSMO_CATALOGUE_IMPORT_TOKEN_FILE` to that file's path. Run the same command with `--send`. The sender targets the existing Supplier Portal development site, posts bounded batches and stops on failure. The same export can be replayed after review. Integrations shows the imported item count and latest accepted snapshot.

For the two-item development pilot, verify `ANU03_1` and `ORD002_1` in the Cosmetics.lk location. Cosmo's authenticated Product Items response supplies the SKU, item ID, vendor, variant and photo. Cosmo's authenticated OSF Profiles response includes the OGF amount for a SKU. Preserve a Standard Selling amount and a promotional amount as independent fields when the source identifies both. Collect GCC from the corresponding price-list record when available. The two catalogue items can be submitted without any OSF reorder or requirement data.

The migration adds empty catalogue product and supplier grant tables. Existing OSF and purchasing records keep their current workflow. Existing procurement brand selections need explicit Admin catalogue approval before granting access to standing catalogue products. Applying the migration, deploying Portal and sending the first real snapshot require separate approval.
