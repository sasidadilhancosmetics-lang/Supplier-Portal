# Component craft (Portal-adapted)

Curated interaction and accessibility craft for Supplier Portal UI work.

**Precedence:** This file never overrides `SKILL.md` brand tokens, supplier-minimal
product rules, or [list-pages.md](list-pages.md) / [staff-vs-supplier.md](staff-vs-supplier.md).
If craft advice conflicts with those, follow the Portal rules.

**Provenance:** Adapted from [ui-design-brain](https://github.com/carmahhawwari/ui-design-brain)
(MIT; component.gallery–sourced patterns). Not a full copy of that skill — only
practices that fit this product’s Electric Green / Brilliant Black system and
existing primitives (`button`, `badge`, dialogs, etc.).

## When to read this

- Building or redesigning a form, dialog, empty state, toast/alert, or control set
- Adding loading / validation / focus behavior
- Reviewing whether new UI feels “generic AI” vs Portal-native

## Shared craft rules

### Layout

- Prefer **single-column** forms (faster scan; better on mobile).
- Keep **consistent vertical lanes** in repeated rows (lists, dense staff views).
- Reserve fixed-width slots for icons/actions when a column would otherwise jump.
- Cards (when used): identity → status/meta → **one** next action — not media-first marketing cards on supplier flows.

### Interaction

- Buttons: **verb-first** labels (“Save changes”, “Schedule delivery”), not “Submit” / “OK”.
- **One primary** action per visible section; secondary = outline/ghost.
- Pending async: disable control + `aria-busy`; prefer in-button pending state over a page-blocking spinner.
- Toggles: immediate effect only; use checkboxes when the form still needs an explicit Save/Submit.
- Modals/dialogs: use sparingly — Portal already avoids unnecessary confirms for suppliers.

### Typography and spacing

- One `h1` per page; strict `h1 → h2 → h3` hierarchy.
- Touch targets ~`min-h-11` (≈44px) on supplier flows (already a hard rule).
- Labels **above** inputs on mobile-first forms; placeholders are format hints, never label replacements.
- Body text readable (≥14px; prefer 16px on supplier forms).

### States

- **Empty:** short plain-language headline + what to do next (CTA or explanation). Soften with existing UI, not decorative stock illustrations unless already in the design system.
- **Loading:** prefer **skeleton** matching layout over a lone spinner; delay spinner noise when content shape is known.
- **Validation:** inline after blur or on submit; failures **stay on the form** (Portal hard rule).
- **Disabled:** visually distinct but still readable; explain why submit is blocked when possible.

## Portal-relevant components (quick rules)

| Component | Portal key rule |
|-----------|-----------------|
| **Button** | Primary = Electric Green for the useful next action; not for filter chrome. Verb-first; one primary per section. |
| **Badge** | Plain-language status; limited palette / meaningful weight — not rainbow enums. |
| **Tabs** | Status-only filters → tabs (Links). Keep quieter than rows. |
| **List / row** | Prefer whole-row cards over sparse multi-column tables for triage (see list-pages). |
| **Table** | Use when comparison/density truly needs columns (e.g. some admin/catalogue views); sticky header + right-align numbers when used. |
| **Form** | Ask only what’s necessary; single column; draft vs final submit meaning must stay clear. |
| **Dialog / modal** | Focus trap; Escape + Cancel; return focus to trigger; keep short — else use a page. |
| **Drawer** | Fine for staff mobile nav / secondary panels; don’t bury supplier primary actions inside drawers. |
| **Toast / flash** | Brief success after final submit/redirect; don’t use toast as the only place for blocking errors. |
| **Alert / status** | `role="alert"` / `role="status"` as appropriate; short copy. |
| **Empty state** | In-place in the list/section; positive framing + next step. |
| **Skeleton** | Match real layout; respect `motion-reduce` for shimmer. |
| **Pagination** | Preserve when the API pages; don’t invent infinite scroll for staff indexes. |
| **Search** | Debounce ~200–300ms when client filtering; keep Apply patterns consistent with existing list pages. |
| **Select / checkbox** | Native-friendly on mobile; don’t replace status tabs with a lone select + neon Apply. |

## Anti-patterns (never for Portal)

From general craft, aligned with Portal:

- Rainbow status badges with no meaning
- Modal-inside-modal (use a page or single dialog)
- Disabled submit with no explanation
- Spinner-only loading for known list/page shapes (prefer skeleton / existing loading.tsx)
- “Click here” links
- Placeholder-only fields (no visible label)
- Equal-weight competing primary buttons
- Tiny text (&lt; 12px)
- Purple gradients / cream-serif “AI defaults” / unrelated theme packs
- Generic SaaS dashboard card grids that ignore supplier-minimal or staff list patterns
- New UI libraries when existing primitives already cover the need

## Explicitly not imported from ui-design-brain

Do **not** apply these here without a separate product decision:

- Style presets (Apple minimal, Creative portfolio, etc.) — Portal brand is fixed
- Marketing heroes / carousels as default patterns
- “5–7 nav items” as a hard cap when staff permission-filtered nav already defines IA
- Replacing list-page card rows with dense data tables by default
