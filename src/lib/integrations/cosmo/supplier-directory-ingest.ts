import "server-only";

import { Prisma } from "@/generated/prisma/client";

import { createId } from "@/lib/id";
import { prisma } from "@/lib/db";

import {
  assertCosmoCompanyBinding,
  authenticateIntegrationCredential,
  touchCredentialLastUsed,
} from "./credentials";
import { CosmoIngestError } from "./errors";
import {
  COSMO_SUPPLIER_DIRECTORY_PURPOSE,
  COSMO_SUPPLIER_DIRECTORY_VERSION,
  cosmoSupplierDirectoryPayloadSchema,
} from "./supplier-directory-schema";

/** Keep concurrent upserts low — Neon WS + interactive txn on Vercel rejects large Promise.all fans. */
const UPSERT_CONCURRENCY = 5;

/**
 * Upsert Cosmo company suppliers into the Portal directory.
 * Does not create Portal Supplier accounts — Admin links registered suppliers later.
 * Auth: same OSF_REQUIREMENTS integration token as Cosmo Send.
 */
export async function ingestCosmoSupplierDirectory(
  authorizationHeader: string | null,
  contractVersionHeader: string | null,
  body: unknown,
) {
  if (contractVersionHeader !== COSMO_SUPPLIER_DIRECTORY_VERSION) {
    throw new CosmoIngestError(
      "VALIDATION",
      `X-Contract-Version must be ${COSMO_SUPPLIER_DIRECTORY_VERSION}.`,
    );
  }

  const parsed = cosmoSupplierDirectoryPayloadSchema.safeParse(body);
  if (!parsed.success) {
    throw new CosmoIngestError(
      "VALIDATION",
      "Request body failed cosmo-supplier-directory.v1 validation.",
      { details: parsed.error.flatten() },
    );
  }

  const payload = parsed.data;
  const credential = await authenticateIntegrationCredential({
    authorizationHeader,
    purpose: "OSF_REQUIREMENTS",
  });
  assertCosmoCompanyBinding(credential, payload.cosmoCompanyId);

  const companyId = credential.companyId;
  const now = new Date();
  const sentAt = new Date(payload.sentAt);

  // Dedupe by cosmoSupplierId (last wins); reject duplicate codes in payload.
  const byId = new Map<string, (typeof payload.items)[number]>();
  for (const item of payload.items) {
    byId.set(item.cosmoSupplierId, item);
  }
  const unique = [...byId.values()];
  const seenCodes = new Set<string>();
  for (const item of unique) {
    if (seenCodes.has(item.code)) {
      throw new CosmoIngestError(
        "VALIDATION",
        `Duplicate supplier code in payload: ${item.code}`,
      );
    }
    seenCodes.add(item.code);
  }

  try {
    await prisma.$transaction(
      async (tx) => {
        for (let i = 0; i < unique.length; i += UPSERT_CONCURRENCY) {
          const slice = unique.slice(i, i + UPSERT_CONCURRENCY);
          await Promise.all(
            slice.map((item) =>
              tx.cosmoSupplierDirectoryEntry.upsert({
                where: {
                  companyId_cosmoSupplierId: {
                    companyId,
                    cosmoSupplierId: item.cosmoSupplierId,
                  },
                },
                create: {
                  id: createId(),
                  companyId,
                  cosmoSupplierId: item.cosmoSupplierId,
                  code: item.code,
                  name: item.name,
                  contactNumber: item.contactNumber?.trim() || null,
                  email: item.email?.trim() || null,
                  address: item.address?.trim() || null,
                  sourceUpdatedAt: item.sourceUpdatedAt
                    ? new Date(item.sourceUpdatedAt)
                    : sentAt,
                  updatedAt: now,
                },
                update: {
                  code: item.code,
                  name: item.name,
                  contactNumber: item.contactNumber?.trim() || null,
                  email: item.email?.trim() || null,
                  address: item.address?.trim() || null,
                  sourceUpdatedAt: item.sourceUpdatedAt
                    ? new Date(item.sourceUpdatedAt)
                    : sentAt,
                  updatedAt: now,
                },
              }),
            ),
          );
        }

        // Full replace semantics: drop directory rows not present in this push.
        if (unique.length === 0) {
          await tx.cosmoSupplierDirectoryEntry.deleteMany({ where: { companyId } });
        } else {
          await tx.cosmoSupplierDirectoryEntry.deleteMany({
            where: {
              companyId,
              cosmoSupplierId: { notIn: unique.map((row) => row.cosmoSupplierId) },
            },
          });
        }

        await tx.cosmoSyncState.upsert({
          where: {
            companyId_purpose: {
              companyId,
              purpose: COSMO_SUPPLIER_DIRECTORY_PURPOSE,
            },
          },
          create: {
            companyId,
            purpose: COSMO_SUPPLIER_DIRECTORY_PURPOSE,
            lastSuccessAt: now,
            lastAttemptAt: now,
            lastItemCount: unique.length,
            lastErrorCode: null,
          },
          update: {
            lastSuccessAt: now,
            lastAttemptAt: now,
            lastItemCount: unique.length,
            lastErrorCode: null,
          },
        });

        await touchCredentialLastUsed({
          credentialId: credential.id,
          now,
          tx,
        });
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
  } catch (error) {
    if (error instanceof CosmoIngestError) throw error;
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        throw new CosmoIngestError(
          "VALIDATION",
          "Supplier directory upsert hit a unique constraint (duplicate Cosmo id or code).",
          { details: { code: error.code, meta: error.meta } },
        );
      }
      if (
        error.code === "P2021" ||
        error.code === "P2022" ||
        /CosmoSupplierDirectoryEntry/i.test(error.message)
      ) {
        throw new CosmoIngestError(
          "TEMPORARY_UNAVAILABLE",
          "Supplier directory table is missing on this database. Apply migration 20261202050000_cosmo_supplier_directory.",
          { retryable: false, details: { code: error.code } },
        );
      }
      if (
        error.code === "P2028" ||
        error.code === "P1001" ||
        error.code === "P1017" ||
        error.code === "P2024"
      ) {
        throw new CosmoIngestError(
          "TEMPORARY_UNAVAILABLE",
          "Database timed out while updating the supplier directory. Retry the push.",
          { retryable: true, details: { code: error.code } },
        );
      }
      throw new CosmoIngestError(
        "TEMPORARY_UNAVAILABLE",
        `Supplier directory could not be updated (${error.code}). Retry the push.`,
        { retryable: true, details: { code: error.code, meta: error.meta } },
      );
    }
    const message = error instanceof Error ? error.message : "unknown error";
    throw new CosmoIngestError(
      "TEMPORARY_UNAVAILABLE",
      `Supplier directory could not be updated. Retry the push. (${message.slice(0, 180)})`,
      { retryable: true },
    );
  }

  return {
    contractVersion: COSMO_SUPPLIER_DIRECTORY_VERSION,
    updated: unique.length,
    purpose: COSMO_SUPPLIER_DIRECTORY_PURPOSE,
  };
}
