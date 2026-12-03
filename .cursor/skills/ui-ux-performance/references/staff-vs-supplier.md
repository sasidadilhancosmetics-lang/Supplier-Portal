# Staff vs supplier surfaces

## Product split

**Supplier does the minimum. Company handles the complexity.**

| Concern | Supplier | Staff / Admin |
|---------|----------|---------------|
| Density | Low — few fields, large targets | Higher — more meta, filters, workflow hints OK |
| Language | Plain, action-oriented (`Need Reply`) | Plain but precise (`Responded`, `Partly responded`) |
| Next action | One CTA per row (`Reply`, `View Response`) | Triage + deep links (`Open`, allocate from detail) |
| Receipt / GRN | Never confirm physical receipt | Company-owned verification |
| Draft vs submit | Must be unmistakable | Staff drafts still need clear state |

## Do not

- Copy supplier “Need Reply” wording onto company pages (different audience).
- Expose negotiation/reserve math on supplier browse lists.
- Add staff-only filters or columns to supplier routes “for consistency.”
- Invent statuses or change query semantics during a visual redesign.

## Shared

- Brand tokens: Brilliant Black / Electric Green / White.
- Existing `button` / `badge` primitives and variants (`success`, `warning`, `outline`).
- Accessibility: tabs, alerts, focus rings, disabled + `aria-busy` while pending.
- Prefer server components; client only for interactive editors.
