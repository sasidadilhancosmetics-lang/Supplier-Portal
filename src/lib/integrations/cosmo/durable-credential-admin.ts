import "server-only";

import { randomBytes } from "node:crypto";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { lockCompanyCatalogue } from "@/lib/osf-imports/catalogue-lock";

import { COSMO_COMPANY_ANY } from "./credentials";
import { hashIntegrationToken } from "./crypto";

const purposeSchema = z.enum(["OSF_WORKING_SET", "COMPANY_CATALOGUE", "OSF_REQUIREMENTS"]);

/**
 * Long-lived Cosmo → Portal credential.
 * Primary Admin path uses OSF_REQUIREMENTS (Cosmo Send token + OSF board).
 * Creating OSF_REQUIREMENTS rotates any existing active token for that purpose.
 */
export async function createDurableCosmoCredential(raw: unknown) {
  const admin = await requireAdmin();
  const parsed = z.object({
    purpose: purposeSchema,
  }).safeParse(raw);
  if (!parsed.success) return { status: "INVALID" } as const;

  const { companyId } = admin;
  const purpose = parsed.data.purpose;
  const scope = {
    companyId,
    cosmoCompanyId: COSMO_COMPANY_ANY,
    purpose,
  };

  return prisma.$transaction(async (tx) => {
    if (!await lockCompanyCatalogue(tx, companyId, "receive-import")) {
      return { status: "UNAVAILABLE" } as const;
    }
    const now = new Date();
    const existing = await tx.integrationCredential.findFirst({
      where: {
        companyId,
        purpose,
        isActive: true,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { id: true },
    });

    // Always rotate: Admin should never be blocked by "already exists".
    if (existing) {
      await tx.integrationCredential.update({
        where: { id: existing.id },
        data: { isActive: false, revokedAt: now },
      });
      await writeAuditLog({
        tx,
        actorUserId: admin.id,
        entityType: "IntegrationCredential",
        entityId: existing.id,
        action: "DURABLE_COSMO_CREDENTIAL_REVOKED",
        afterJson: { purpose, reason: "rotated_for_new_cosmo_connection" },
      });
    }

    const token = randomBytes(32).toString("base64url");
    const label =
      purpose === "COMPANY_CATALOGUE" ? "Cosmo catalogue (optional)" :
      purpose === "OSF_WORKING_SET" ? "Cosmo OSF board (legacy publisher)" :
      "Cosmo OS connection";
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
      afterJson: { ...scope, binding: "OSF_FIRST_ANY_COSMO_COMPANY" },
    });
    return { status: "CREATED", token, purpose } as const;
  });
}
