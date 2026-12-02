import { z } from "zod";

export const COSMO_SUPPLIER_DIRECTORY_VERSION = "cosmo-supplier-directory.v1" as const;
export const COSMO_SUPPLIER_DIRECTORY_MAX_ITEMS = 5000;
export const COSMO_SUPPLIER_DIRECTORY_PURPOSE = "SUPPLIER_DIRECTORY" as const;

const trimmed = z.string().trim().min(1);

export const cosmoSupplierDirectoryItemSchema = z.object({
  cosmoSupplierId: trimmed.max(200),
  code: trimmed
    .max(32)
    .transform((value) => value.toUpperCase())
    .refine((value) => /^[A-Z0-9][A-Z0-9_-]{0,31}$/.test(value), {
      message: "code must be alphanumeric (with _ or -)",
    }),
  name: trimmed.max(200),
  contactNumber: z.string().trim().max(64).optional().nullable(),
  email: z.string().trim().max(320).optional().nullable(),
  address: z.string().trim().max(2000).optional().nullable(),
  sourceUpdatedAt: z.string().datetime().optional(),
});

export const cosmoSupplierDirectoryPayloadSchema = z.object({
  contractVersion: z.literal(COSMO_SUPPLIER_DIRECTORY_VERSION),
  cosmoCompanyId: trimmed.max(200),
  sentAt: z.string().datetime(),
  items: z
    .array(cosmoSupplierDirectoryItemSchema)
    .max(COSMO_SUPPLIER_DIRECTORY_MAX_ITEMS),
});

export type CosmoSupplierDirectoryPayload = z.infer<
  typeof cosmoSupplierDirectoryPayloadSchema
>;
