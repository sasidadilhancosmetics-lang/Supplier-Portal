# List pages (staff + supplier)

Use when building or redesigning index/list screens (requests, requirements, orders, deliveries).

## Goals

- Scanable rows with clear hierarchy: **primary identity → status → secondary meta → one next action**.
- Filters that do not outshine the data.
- Same routes and query contracts — UI-only changes must not alter domain behavior.

## Layout pattern (canonical)

Living examples:

- Staff cards + status tabs: `src/app/staff/requirements/page.tsx` (draft requirements; not primary nav)
- Staff **Company Requests** (same family): `src/app/staff/requests/page.tsx`
- Staff **Supplier Offers**: `src/app/staff/offers/page.tsx`
- Staff orders (same family): `src/app/staff/orders/page.tsx`
- Supplier minimal cards + action tabs: `src/app/supplier/requests/page.tsx`

### Header

- One title, one short supporting line (workflow hint, not a paragraph of policy).
- Optional soft primary wash on a bordered hero card for staff indexes (see Requirements).
- Put the primary create/send CTA in the header only when the page owns that action.

### Status filters

- Prefer **status tabs** (`role="tablist"`) with Link navigation when status is the main filter.
- Selected tab = `button` default (Electric Green); others = outline.
- Use a bordered filter **form** only for search / multi-field filters. Do not wrap a lone status `<select>` + loud Apply in a wide empty card.
- Apply / Filter buttons are secondary chrome — never the brightest thing on a browse page.

### Rows

- Prefer **whole-row links** (card or dense row) over a single underlined cell.
- Primary text: the thing the user recognizes first (supplier, requirement title, order number).
- Status: plain-language badge (never raw enums like `PARTIALLY_RESPONDED`).
- Meta line: brand · counts · dates in muted text.
- One visible next-action label (`Open`, `Allocate`, `Need Reply`) — `pointer-events-none` fake button inside the row link is fine when the whole card navigates.
- Touch targets for real controls stay ~`min-h-11`.

### Empty + errors

- Empty: dashed bordered status block with short guidance and optional CTA.
- Errors: `role="alert"` with destructive border/background treatment.

### Pagination

- When the query returns `page` / `pageCount` / `total`, show them. Do not silently drop paging UI.

### Tables vs cards

| Audience | Default |
|----------|---------|
| Supplier | Cards / stacked rows (mobile-first) |
| Staff browse / triage | Cards or compact linked rows (Requirements / Requests pattern) |
| Staff dense comparison | Table OK when many columns must align; keep row clickable and status labeled |

## Visual hierarchy checklist

1. Does Electric Green highlight the **next useful action**, not Apply/Filter chrome?
2. Can someone find a specific supplier/request in under 3 seconds?
3. Are deadline and reserve copy distinct when both appear? (See domain docs — never equate them.)
4. Is there only one obvious path into the detail page per row?
