import { z } from "zod";

import { catalogueImageUrl } from "@/lib/supplier/catalogue-image";

export const COMPANY_CATALOGUE_VERSION = "cosmo-company-catalogue.v1";

const id = z.string().trim().min(1).max(128);
const shopifyId = z.string().regex(/^[1-9][0-9]{0,29}$/);
const price = z.string().regex(/^\d{1,16}(\.\d{1,2})?$/).nullish();
const stockQty = z.string().regex(/^\d{1,14}(\.\d{1,4})?$/);

export const companyPricesSchema = z.strictObject({
  standard: price,
  ogf: price,
  gcc: price,
  discount: price,
  compareAt: price,
});

export const companyCatalogueStockSchema = z.strictObject({
  onHand: stockQty,
  observedAt: z.iso.datetime().optional(),
});

export const companyCatalogueSchema = z.strictObject({
  contractVersion: z.literal(COMPANY_CATALOGUE_VERSION),
  cosmoCompanyId: id,
  observedAt: z.iso.datetime(),
  items: z.array(z.strictObject({
    cosmoProductItemId: id,
    sku: z.string().trim().min(1).max(200),
    name: z.string().trim().min(1).max(200),
    barcode: z.string().trim().max(64).nullish(),
    brand: z.string().trim().min(1).max(200),
    prices: companyPricesSchema,
    stock: companyCatalogueStockSchema.optional(),
    photo: z.strictObject({
      locationId: id,
      storeHostname: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}\.myshopify\.com$/),
      shopifyProductId: shopifyId,
      shopifyVariantId: shopifyId,
      imageUrl: z.string().transform((value, context) => {
        const url = catalogueImageUrl(value);
        if (url) return url;
        context.addIssue({ code: "custom", message: "A Shopify CDN image is required." });
        return z.NEVER;
      }),
    }).optional(),
  })).min(1).max(50),
}).refine(({ items }) =>
  new Set(items.map(({ sku }) => sku)).size === items.length &&
  new Set(items.map(({ cosmoProductItemId }) => cosmoProductItemId)).size === items.length,
  "Each SKU and Cosmo item must appear only once.");
