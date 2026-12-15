import { z } from "zod";

const positiveQty = z
  .string()
  .trim()
  .regex(/^\d{1,14}(?:\.\d{1,4})?$/, "Enter a valid quantity.")
  .refine((v) => /[1-9]/.test(v), "Quantity must be greater than zero.");

const positivePrice = z
  .string()
  .trim()
  .regex(/^\d{1,16}(?:\.\d{1,2})?$/, "Enter a valid price.")
  .refine((v) => /[1-9]/.test(v), "Price must be greater than zero.");

const calendarDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");

const mediaInput = z
  .object({
    contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
    /** Base64 without data: URL prefix. */
    base64: z.string().min(1).max(700_000),
  })
  .optional();

const catalogueLine = z.object({
  kind: z.literal("catalogue"),
  productId: z.string().min(1).max(128),
  quantity: positiveQty,
  unitPrice: positivePrice,
  currencyCode: z.string().trim().min(1).max(8).default("LKR"),
  deliveryImmediate: z.boolean(),
  availableDate: calendarDate.nullable().optional(),
});

const newItemLine = z.object({
  kind: z.literal("new"),
  proposedName: z.string().trim().min(1).max(200),
  proposedBrandName: z.string().trim().min(1, "Enter the brand.").max(100),
  proposedBarcode: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z-]{4,32}$/, "Enter a valid barcode (4–32 letters, digits or dashes)."),
  quantity: positiveQty,
  unitPrice: positivePrice,
  currencyCode: z.string().trim().min(1).max(8).default("LKR"),
  deliveryImmediate: z.boolean(),
  availableDate: calendarDate.nullable().optional(),
  media: mediaInput,
});

const lineSchema = z.discriminatedUnion("kind", [catalogueLine, newItemLine]).superRefine(
  (line, ctx) => {
    if (line.deliveryImmediate) {
      if (line.availableDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Immediate delivery cannot include a date.",
          path: ["availableDate"],
        });
      }
    } else if (!line.availableDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Choose Immediate or a delivery date.",
        path: ["availableDate"],
      });
    }
    if (line.kind === "new" && !line.media) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Attach a photo for a new item.",
        path: ["media"],
      });
    }
  },
);

export const submitProductOfferSchema = z.object({
  notes: z.string().trim().max(1000).optional(),
  lines: z.array(lineSchema).min(1).max(20),
});

export const rejectProductOfferSchema = z.object({
  productOfferId: z.string().min(1).max(128),
  reason: z.string().trim().max(500).optional(),
});

export const acceptProductOfferSchema = z.object({
  productOfferId: z.string().min(1).max(128),
  idempotencyKey: z.string().uuid(),
});

export type SubmitProductOfferInput = z.infer<typeof submitProductOfferSchema>;
export type AcceptProductOfferInput = z.infer<typeof acceptProductOfferSchema>;

export function canonicalAcceptPayload(input: AcceptProductOfferInput) {
  return { productOfferId: input.productOfferId };
}
