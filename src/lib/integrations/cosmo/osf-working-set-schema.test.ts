import { describe, expect, it } from "vitest";

import { OSF_WORKING_SET_VERSION, osfWorkingSetSchema } from "./osf-working-set-schema";

describe("osfWorkingSetSchema", () => {
  it("accepts a valid working-set batch", () => {
    const parsed = osfWorkingSetSchema.safeParse({
      contractVersion: OSF_WORKING_SET_VERSION,
      cosmoCompanyId: "cosmo",
      observedAt: "2026-11-30T10:00:00.000Z",
      items: [{
        sku: "ANU03_1",
        name: "Serum",
        brand: "Anua",
        reorderQty: "107",
        rop: "200",
        stockOnHand: "40",
        erp1Priority: "High",
      }],
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects duplicate SKUs", () => {
    const item = { sku: "A", name: "N", brand: "B", reorderQty: "1" };
    expect(osfWorkingSetSchema.safeParse({
      contractVersion: OSF_WORKING_SET_VERSION,
      cosmoCompanyId: "cosmo",
      observedAt: "2026-11-30T10:00:00.000Z",
      items: [item, item],
    }).success).toBe(false);
  });
});
