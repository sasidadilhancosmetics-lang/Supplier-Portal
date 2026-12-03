-- OSF board list sort support (brandName, name, sku).
-- NOT applied automatically — requires explicit owner approval on development Neon.

CREATE INDEX IF NOT EXISTS "OsfWorkingItem_board_sort_idx"
ON "OsfWorkingItem" ("companyId", "brandName", "name", "sku");
