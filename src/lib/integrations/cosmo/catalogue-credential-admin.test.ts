import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { db, requireAdmin, lock, audit } = vi.hoisted(() => ({
  db: { $transaction: vi.fn(), integrationCredential: { findFirst: vi.fn(), create: vi.fn() } },
  requireAdmin: vi.fn(),
  lock: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/auth/guards", () => ({ requireAdmin }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: audit }));
vi.mock("@/lib/osf-imports/catalogue-lock", () => ({ lockCompanyCatalogue: lock }));

import { createCompanyCatalogueCredential } from "./catalogue-credential-admin";

beforeEach(() => {
  vi.resetAllMocks();
  requireAdmin.mockResolvedValue({ id: "admin", companyId: "portal-company" });
  lock.mockResolvedValue(true);
  db.$transaction.mockImplementation((work) => work(db));
  db.integrationCredential.create.mockResolvedValue({ id: "credential" });
});

describe("catalogue credential issuance", () => {
  it("rejects non-admins before accessing the company ledger", async () => {
    requireAdmin.mockRejectedValue(new Error("Forbidden"));
    await expect(createCompanyCatalogueCredential("cosmo-company")).rejects.toThrow("Forbidden");
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("binds a one-hour catalogue credential and stores only its hash and prefix", async () => {
    const before = Date.now();
    const result = await createCompanyCatalogueCredential("cosmo-company");
    expect(result.status).toBe("CREATED");
    if (result.status !== "CREATED") return;
    expect(Date.parse(result.expiresAt) - before).toBeGreaterThanOrEqual(3_600_000);
    expect(db.integrationCredential.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        companyId: "portal-company", cosmoCompanyId: "cosmo-company", purpose: "COMPANY_CATALOGUE",
        tokenHash: createHash("sha256").update(result.token).digest("hex"),
        tokenPrefix: result.token.slice(0, 8),
      }),
    }));
    expect(JSON.stringify(db.integrationCredential.create.mock.calls)).not.toContain(result.token);
    expect(JSON.stringify(audit.mock.calls)).not.toContain(result.token);
  });

  it("leaves an active catalogue credential unchanged", async () => {
    db.integrationCredential.findFirst.mockResolvedValue({ id: "existing" });
    expect(await createCompanyCatalogueCredential("cosmo-company")).toEqual({ status: "ACTIVE_EXISTS" });
    expect(db.integrationCredential.create).not.toHaveBeenCalled();
  });
});
