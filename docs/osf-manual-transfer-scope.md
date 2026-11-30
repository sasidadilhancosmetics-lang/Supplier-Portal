# First Cosmo-origin development transfer

## Completed prerequisite

The Portal synthetic HTTPS acceptance passed, including automatic references, Draft requirements and identical replay. The PostgreSQL ingest suite now passes **12/12**, including real transaction rollback and verified fixture cleanup. No live Cosmo transfer has occurred.

## Pinned destination

- Portal: `https://supplier-portal-bi7h.vercel.app`
- Endpoint: `/api/integrations/cosmo/v1/requirement-imports`
- Vercel project: `prj_SPKMl3UFMQlhQgKFZWxjXb066MhE`
- Portal company: `cmwbze3sbdec61b9a38ebfb8f` (Purchasing Company, development)
- Neon: `holy-art-38015209` / `br-morning-glade-b3odmb6e` / `neondb`
- Contract: `cosmo-osf-push.v1`

## Selected source and items

The owner selected production Cosmo at `https://os.cosmetics.lk` and authorized choosing any two existing OSF items. The previously confirmed source company is `cmn2xcas1002crl5xtgoq28f5`. A read-only production Vercel metadata check for the known project `prj_z9BAwowyqPkEzgOvXXJgFgF3HKQp` under `chamis-projects-38fa5855` returned HTTP 403 with the current Vercel connection. Current source deployment/team/configuration readiness is therefore unverified; do not assume connection keys are absent or replace existing values. Configuration changes, credential provisioning, production redeployment and transfer remain unexecuted.

The owner supplied the production Supplier orders table with these two items:

| SKU | Description | Displayed reorder quantity |
| --- | --- | ---: |
| `ANU03_1` | Anua Niacinamide 10% + TXA 4% Serum 30ml | 107 |
| `ORD002_1` | The Ordinary Multi-Peptide Serum For Hair Density 60ml | 18 |

Supplier allocations are 0 for both rows, so no request suggestions are selected in this view. These are displayed quantities, not a frozen payload: the existing sender recomputes TOTAL ORDER QTY when preparing. Resolve and verify the exact source vendor IDs/names, company/as-of date and recomputed quantities before sending. Do not infer vendor IDs from product titles. Create one Draft requirement per resolved source brand; reuse existing unambiguous Portal product references and create only missing ones. No same-brand restriction is assumed after the owner authorized any two OSF items.

The inbound credential must bind that exact source company to the pinned Portal company. The prior synthetic credential is revoked and is not suitable for this transfer. The owner subsequently approved a real-source, Portal-development acceptance credential. One such credential is provisioned, expires 28 November 2026 at 17:55 Asia/Colombo, and its value is only in a restricted ignored local file. It is not recorded here. Source-side production configuration and deployment remain unexecuted and require the authorized operator to verify the exact project/environment/current deployment before proceeding.

## Existing manual send and retry

Cosmo already has `POST /api/admin/osf/supplier-orders/send`. Its first request prepares a transfer and returns an opaque retry ticket; the send request using that ticket submits the fixed payload to Portal. The ticket preserves the original idempotency key and `sentAt`. Treat it as private and do not log or commit it. The preparation step must use an authorized source session and approved item selection. The current UI button performs prepare and send consecutively in one click; it is not a review-only or readiness-check button. Do not use it to probe an unverified destination.

Before execution, verify the deployed source has the reviewed implementation and the destination URL is exact. Confirm `SUPPLIER_PORTAL_BASE_URL` and `SUPPLIER_PORTAL_INTEGRATION_TOKEN` only within the selected source environment. Configuring these in production or redeploying production is a separate sensitive action. Keep all automatic sending disabled.

For the approved manual send, expect HTTP 201 and one Draft requirement for the selected brand; only missing, unambiguous positive-quantity product references should be newly provisioned. Reuse the same prepared ticket for one replay: expect HTTP 200, the same import/requirement IDs, no duplicate references and no loss of Staff edits. Do not regenerate a payload with the same key and a new timestamp.

Stop at Draft review. Do not confirm the import, send Supplier requests, create POs, post ERP stock or delete records as part of this transfer. Record all created IDs and reconcile expected new/reference counts against the approved selection. Cleanup or retention decisions require the corresponding authorization.
