import { z } from "zod";

export const OSF_WORKING_SET_VERSION = "cosmo-osf-working-set.v1";

const id = z.string().trim().min(1).max(128);
const qty = z.string().regex(/^\d{1,14}(\.\d{1,4})?$/);

export const osfWorkingSetSchema = z.strictObject({
  contractVersion: z.literal(OSF_WORKING_SET_VERSION),
  cosmoCompanyId: id,
  observedAt: z.iso.datetime(),
  items: z.array(z.strictObject({
    cosmoProductItemId: id.optional(),
    sku: z.string().trim().min(1).max(200),
    name: z.string().trim().min(1).max(200),
    barcode: z.string().trim().max(64).nullish(),
    brand: z.string().trim().min(1).max(200),
    erp1Priority: z.string().trim().max(64).nullish(),
    erp2Priority: z.string().trim().max(64).nullish(),
    rop: qty.nullish(),
    reorderQty: qty,
    stockOnHand: qty.nullish(),
  })).min(1).max(100),
}).refine(({ items }) => new Set(items.map(({ sku }) => sku)).size === items.length,
  "Each SKU must appear only once.");
