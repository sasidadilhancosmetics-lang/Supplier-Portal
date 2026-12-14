import { describe, expect, it } from "vitest";

import { Prisma } from "@/generated/prisma/client";

describe("generated Prisma client Stage 5B shape", () => {
  it("includes SupplierRequest.responseDeadline after migration generate", () => {
    expect(Prisma.SupplierRequestScalarFieldEnum.responseDeadline).toBe(
      "responseDeadline",
    );
  });

  it("includes MANAGE_REQUIREMENTS in system staff permission codes", async () => {
    const { SYSTEM_STAFF_PERMISSION_CODES } = await import(
      "@/lib/auth/staff-permission-codes"
    );
    expect(SYSTEM_STAFF_PERMISSION_CODES).toContain("MANAGE_REQUIREMENTS");
  });
});
