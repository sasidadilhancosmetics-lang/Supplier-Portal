# Supplier product offers (Accept → PO)

Supplier-initiated commercial offers. Separate from company→supplier availability requests and from price negotiation on those requests.

## Locked MVP rules (3 December 2026)

- Supplier submits a `ProductOffer` (`DRAFT` → `SUBMITTED`) with one or more lines.
- **Catalogue line:** product must be in the supplier’s **approved** catalogue brand access; photo from approved catalogue media; supplier price may pre-fill from their latest catalogue revision.
- **New-item line:** title + photo + qty + price + delivery; optional company brand for labeling. **Not** a catalogue grant.
- Delivery is **Immediate** or a **calendar date** (always shown that way in UI).
- Company **Reject** → `STAFF_NOT_INTERESTED`.
- Company **Accept** (permission `ALLOCATE_ORDER`, ADMIN bypass) → create `PurchaseOrder` `SENT` + `OrderItem` snapshots, set offer `CONVERTED_TO_ORDER`. No Interested/reconfirm step in MVP.
- Accept on a new-item line creates a `Product` with `masterStatus = PROVISIONAL` for the PO line only. No Cosmo/ERP invent, no catalogue brand auto-grant.
- Offer validity window on submit: **7×24h UTC** (`validUntil`).
- After Accept, supplier uses existing Orders → confirm → schedule delivery.

## Routes

| Path | Purpose |
| --- | --- |
| `/supplier/offers` | Supplier offer list |
| `/supplier/offers/new` | Create / submit offer |
| `/supplier/offers/[id]` | Supplier offer detail |
| `/staff/offers` | Company inbox (product offers + Price replies tab) |
| `/staff/offers/[id]` | Company review Accept / Reject |
| `/api/product-offers/media/[itemId]` | Authenticated offer photo |

## Permissions

| Action | Guard |
| --- | --- |
| Supplier draft/submit | `requireSupplier` + ACTIVE supplier + session `supplierId` |
| Company list/view | `SEND_SUPPLIER_REQUEST` (ADMIN bypass) |
| Accept | `ALLOCATE_ORDER` (ADMIN bypass) |
| Reject | `SEND_SUPPLIER_REQUEST` (ADMIN bypass) |

Cross-supplier / cross-company → `NOT_FOUND`.

## Out of scope

- Catalogue brand auto-grant on Accept
- ERP_LINKED promotion from offer conversion
- Changing OSF board / company request allocate rules
