import "server-only";

import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";

/**
 * Revoke an inbound Cosmo IntegrationCredential for this Portal company.
 */
export async function revokeCosmoCredential(rawId: unknown) {
  const admin = await requireAdmin();
  const id = z.string().min(1).max(128).safeParse(rawId);
  if (!id.success) return { status: "INVALID" } as const;

  const credential = await prisma.integrationCredential.findFirst({
    where: { id: id.data, companyId: admin.companyId },
    select: { id: true, purpose: true, revokedAt: true, isActive: true },
  });
  if (!credential) return { status: "NOT_FOUND" } as const;
  if (credential.revokedAt || !credential.isActive) {
    return { status: "ALREADY_REVOKED" } as const;
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.integrationCredential.update({
      where: { id: credential.id },
      data: { isActive: false, revokedAt: now },
    });
    await writeAuditLog({
      tx,
      actorUserId: admin.id,
      entityType: "IntegrationCredential",
      entityId: credential.id,
      action: "DURABLE_COSMO_CREDENTIAL_REVOKED",
      afterJson: { purpose: credential.purpose, reason: "admin_revoke" },
    });
  });

  return { status: "REVOKED" } as const;
}
