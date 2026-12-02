import { describe, expect, it } from "vitest";

import {
  COSMO_SUPPLIER_DIRECTORY_VERSION,
  cosmoSupplierDirectoryPayloadSchema,
} from "./supplier-directory-schema";

describe("cosmo-supplier-directory.v1 schema", () => {
  it("accepts a bounded supplier directory payload", () => {
    const parsed = cosmoSupplierDirectoryPayloadSchema.parse({
      contractVersion: COSMO_SUPPLIER_DIRECTORY_VERSION,
      cosmoCompanyId: "cosmo-co-1",
      sentAt: "2026-12-02T05:00:00.000Z",
      items: [
        {
          cosmoSupplierId: "sup_1",
          code: "out0119",
          name: "Acme Supplies",
          email: "a@example.com",
        },
      ],
    });
    expect(parsed.items[0]?.code).toBe("OUT0119");
  });

  it("rejects duplicate-looking invalid codes", () => {
    expect(() =>
      cosmoSupplierDirectoryPayloadSchema.parse({
        contractVersion: COSMO_SUPPLIER_DIRECTORY_VERSION,
        cosmoCompanyId: "cosmo-co-1",
        sentAt: "2026-12-02T05:00:00.000Z",
        items: [
          {
            cosmoSupplierId: "sup_1",
            code: "bad code",
            name: "Bad",
          },
        ],
      }),
    ).toThrow();
  });
});
