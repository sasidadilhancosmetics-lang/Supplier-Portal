import "server-only";

import { randomBytes } from "node:crypto";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { lockCompanyCatalogue } from "@/lib/osf-imports/catalogue-lock";

import { hashIntegrationToken } from "./crypto";

const sourceSchema = z.string().trim().regex(/^[A-Za-z0-9_-]{1,128}$/);
const purposeSchema = z.enum(["OSF_WORKING_SET", "COMPANY_CATALOGUE", "OSF_REQUIREMENTS"]);

/** Long-lived Cosmo → Portal credential (rotatable). Primary path for always-on sync. */
export async function createDurableCosmoCredential(raw: unknown) {
  const admin = await requireAdmin();
  const parsed = z.object({
    cosmoCompanyId: sourceSchema,
    purpose: purposeSchema,
  }).safeParse(raw);
  if (!parsed.success) return { status: "INVALID" } as const;

  const { companyId } = admin;
  const scope = {
    companyId,
    cosmoCompanyId: parsed.data.cosmoCompanyId,
    purpose: parsed.data.purpose,
  };

  return prisma.$transaction(async (tx) => {
    if (!await lockCompanyCatalogue(tx, companyId, "receive-import")) {
      return { status: "UNAVAILABLE" } as const;
    }
    const now = new Date();
    const existing = await tx.integrationCredential.findFirst({
      where: {
        ...scope,
        isActive: true,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { id: true },
    });
    if (existing) return { status: "ACTIVE_EXISTS" } as const;

    const token = randomBytes(32).toString("base64url");
    const label =
      parsed.data.purpose === "OSF_WORKING_SET" ? "Cosmo OSF working-set sync" :
      parsed.data.purpose === "COMPANY_CATALOGUE" ? "Cosmo catalogue sync" :
      "Cosmo OSF requirements sync";
    const { id } = await tx.integrationCredential.create({
      data: {
        ...scope,
        name: label,
        tokenHash: hashIntegrationToken(token),
        tokenPrefix: token.slice(0, 8),
        expiresAt: null,
        createdById: admin.id,
      },
      select: { id: true },
    });
    await writeAuditLog({
      tx,
      actorUserId: admin.id,
      entityType: "IntegrationCredential",
      entityId: id,
      action: "DURABLE_COSMO_CREDENTIAL_CREATED",
      afterJson: { ...scope },
    });
    return { status: "CREATED", token, purpose: parsed.data.purpose } as const;
  });
}
