# Standing company catalogue

The company catalogue is separate from purchasing requirements. A catalogue import stores Cosmo product identity, company prices and an optional Shopify photo. It creates no requirement, supplier request or purchase order.

## Admin and supplier access

- Admin sees all supplied company price fields in **Products → Company items** and can filter by brand. Standard Selling, OGF, GCC, Discount and Compare-at appear separately when present.
- Admin assigns and reviews catalogue brands from each supplier's **Manage catalogue brand access** page.
- An active supplier can request a brand from **Catalogue → Manage catalogue brands**. Approved grants allow the supplier to view its products and edit their own prices. Pending requests, existing procurement brand selections and All Brands confer no standing catalogue access.
- Supplier catalogue reads project product details, approved photos and the requesting supplier's latest price. They exclude company prices. Existing SKU exclusions and supplier price revisions still apply.

## Cosmo import contract

Send a JSON snapshot to `POST /api/integrations/cosmo/v1/company-catalogue` with `X-Contract-Version: cosmo-company-catalogue.v1` and a bearer credential scoped to `COMPANY_CATALOGUE`. The credential binds one Cosmo company to one Portal company. OSF credentials keep their existing `OSF_REQUIREMENTS` scope.

The payload contains `contractVersion`, `cosmoCompanyId`, UTC `observedAt` and one to 50 `items`. Each item has the exact `cosmoProductItemId`, `sku`, product `name`, `brand` and a `prices` object. Price keys are `standard`, `ogf`, `gcc`, `discount` and `compareAt`. Supply amounts as LKR decimal strings. Omit unavailable fields or send null. Supply the active promotional price as `discount` and keep the comparison amount under `compareAt`. Do not infer a promotion from inventory or OSF reorder quantities.

An optional `photo` contains the Cosmo `locationId`, `storeHostname`, numeric `shopifyProductId` and `shopifyVariantId` as strings, and `imageUrl` on the Shopify CDN. New photo mappings can be stored during import. The existing Cosmo media refresh handles later changes and reviews. Equal or older snapshots do not overwrite newer catalogue prices.

## Rollout

The Portal import endpoint and UI are available in the local source. The Cosmo exporter or approved one-time source relay still needs to supply the price snapshot. Cosmo stores OGF and GCC on its OSF product profile and distinguishes promotion from compare-at in its catalogue price logic. Validate the exact source prices and their variant and company before accepting the pilot items.

For the two-item development pilot, verify `ANU03_1` and `ORD002_1` in the Cosmetics.lk location. Cosmo's authenticated Product Items response supplies the SKU, item ID, vendor, variant and photo. Cosmo's authenticated OSF Profiles response includes the OGF amount for a SKU. Preserve a Standard Selling amount and a promotional amount as independent fields when the source identifies both. Collect GCC from the corresponding price-list record when available. The two catalogue items can be submitted without any OSF reorder or requirement data.

The migration adds empty catalogue product and supplier grant tables. Existing OSF and purchasing records keep their current workflow. Existing procurement brand selections need explicit Admin catalogue approval before granting access to standing catalogue products. Applying the migration, deploying Portal and sending the first real snapshot require separate approval.
