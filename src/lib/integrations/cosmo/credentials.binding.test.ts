import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {} }));

import {
  assertCosmoCompanyBinding,
  COSMO_COMPANY_ANY,
  type AuthenticatedIntegrationCredential,
} from "./credentials";
import { CosmoIngestError } from "./errors";

const base: AuthenticatedIntegrationCredential = {
  id: "cred",
  companyId: "portal",
  cosmoCompanyId: "cosmo-a",
  name: "test",
  tokenPrefix: "abcd",
};

describe("assertCosmoCompanyBinding", () => {
  it("allows any Cosmo company when the credential is OSF-first", () => {
    expect(() => assertCosmoCompanyBinding(
      { ...base, cosmoCompanyId: COSMO_COMPANY_ANY },
      "cosmo-b",
    )).not.toThrow();
  });

  it("still enforces a single-company binding when set", () => {
    expect(() => assertCosmoCompanyBinding(base, "cosmo-a")).not.toThrow();
    expect(() => assertCosmoCompanyBinding(base, "cosmo-b")).toThrow(CosmoIngestError);
  });
});
