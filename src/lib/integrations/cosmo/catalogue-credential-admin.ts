import "server-only";

import { randomBytes } from "node:crypto";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { lockCompanyCatalogue } from "@/lib/osf-imports/catalogue-lock";

import { hashIntegrationToken } from "./crypto";

const sourceSchema = z.string().trim().regex(/^[A-Za-z0-9_-]{1,128}$/);

export async function createCompanyCatalogueCredential(rawCompanyId: unknown) {
  const admin = await requireAdmin();
  const source = sourceSchema.safeParse(rawCompanyId);
  if (!source.success) return { status: "INVALID" } as const;
  const { companyId } = admin;
  const scope = { companyId, cosmoCompanyId: source.data, purpose: "COMPANY_CATALOGUE" };
  return prisma.$transaction(async (tx) => {
    if (!await lockCompanyCatalogue(tx, companyId, "receive-import")) return { status: "UNAVAILABLE" } as const;
    const now = new Date();
    const existing = await tx.integrationCredential.findFirst({
      where: { ...scope, isActive: true, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      select: { id: true },
    });
    if (existing) return { status: "ACTIVE_EXISTS" } as const;
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);
    const { id } = await tx.integrationCredential.create({
      data: {
        ...scope, name: "Cosmo catalogue import", tokenHash: hashIntegrationToken(token),
        tokenPrefix: token.slice(0, 8), expiresAt, createdById: admin.id,
      },
      select: { id: true },
    });
    await writeAuditLog({
      tx, actorUserId: admin.id, entityType: "IntegrationCredential", entityId: id,
      action: "CATALOGUE_CREDENTIAL_CREATED", afterJson: { ...scope, expiresAt: expiresAt.toISOString() },
    });
    return { status: "CREATED", token, expiresAt: expiresAt.toISOString() } as const;
  });
}
