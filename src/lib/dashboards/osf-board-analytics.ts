import "server-only";

import { Prisma } from "@/generated/prisma/client";

import { prisma } from "@/lib/db";
import { parseCoverageThreshold } from "@/lib/osf-imports/stock-coverage";

export const DEFAULT_OSF_REORDER_THRESHOLD_PCT = "70";

export type OsfBoardAnalytics = {
  thresholdPct: string;
  totalItems: number;
  belowThreshold: number;
  atOrAboveThreshold: number;
  unknownCoverage: number;
  zeroRop: number;
  missingStock: number;
  belowReorderQtySum: string;
  priorityBelow: Array<{ label: string; count: number }>;
  brandBelow: Array<{ label: string; count: number }>;
  coverageBuckets: Array<{ label: string; count: number }>;
  sync: {
    lastSuccessAt: string | null;
    lastItemCount: number | null;
    lastErrorCode: string | null;
  } | null;
};

function thresholdParts(raw: string | undefined) {
  const text =
    typeof raw === "string" && raw.trim()
      ? raw.trim()
      : DEFAULT_OSF_REORDER_THRESHOLD_PCT;
  const parsed = parseCoverageThreshold(text);
  if (!parsed) {
    return {
      text: DEFAULT_OSF_REORDER_THRESHOLD_PCT,
      scale: 1,
      value: 70,
    };
  }
  return {
    text,
    scale: Number(parsed.scale),
    value: Number(parsed.value),
  };
}

/**
 * Aggregate OSF board (`OsfWorkingItem`) for staff dashboard charts.
 * "Below threshold" matches board Max stock / ROP % filter math.
 */
export async function getOsfBoardAnalytics(
  companyId: string,
  thresholdRaw?: string,
): Promise<OsfBoardAnalytics> {
  const threshold = thresholdParts(thresholdRaw);
  const scale = threshold.scale;
  const value = threshold.value;

  const [
    totalItems,
    belowThreshold,
    atOrAboveThreshold,
    unknownCoverage,
    zeroRop,
    missingStock,
    belowQtyRows,
    priorityRows,
    brandRows,
    bucketRows,
    sync,
  ] = await Promise.all([
    prisma.osfWorkingItem.count({ where: { companyId } }),
    prisma.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
      SELECT COUNT(*)::bigint AS count
      FROM "OsfWorkingItem"
      WHERE "companyId" = ${companyId}
        AND "stockOnHand" IS NOT NULL
        AND "rop" IS NOT NULL
        AND "rop" > 0
        AND "stockOnHand" * 100 * ${scale} < "rop" * ${value}
    `),
    prisma.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
      SELECT COUNT(*)::bigint AS count
      FROM "OsfWorkingItem"
      WHERE "companyId" = ${companyId}
        AND "stockOnHand" IS NOT NULL
        AND "rop" IS NOT NULL
        AND "rop" > 0
        AND "stockOnHand" * 100 * ${scale} >= "rop" * ${value}
    `),
    prisma.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
      SELECT COUNT(*)::bigint AS count
      FROM "OsfWorkingItem"
      WHERE "companyId" = ${companyId}
        AND (
          "stockOnHand" IS NULL
          OR "rop" IS NULL
          OR "rop" < 0
        )
    `),
    prisma.osfWorkingItem.count({
      where: { companyId, rop: { equals: 0 } },
    }),
    prisma.osfWorkingItem.count({
      where: { companyId, stockOnHand: null },
    }),
    prisma.$queryRaw<Array<{ sum: string | null }>>(Prisma.sql`
      SELECT COALESCE(SUM("reorderQty"), 0)::text AS sum
      FROM "OsfWorkingItem"
      WHERE "companyId" = ${companyId}
        AND "stockOnHand" IS NOT NULL
        AND "rop" IS NOT NULL
        AND "rop" > 0
        AND "stockOnHand" * 100 * ${scale} < "rop" * ${value}
    `),
    prisma.$queryRaw<Array<{ label: string; count: bigint }>>(Prisma.sql`
      SELECT
        COALESCE(
          NULLIF(TRIM(COALESCE("erp1Priority", "erp2Priority")), ''),
          'Unspecified'
        ) AS label,
        COUNT(*)::bigint AS count
      FROM "OsfWorkingItem"
      WHERE "companyId" = ${companyId}
        AND "stockOnHand" IS NOT NULL
        AND "rop" IS NOT NULL
        AND "rop" > 0
        AND "stockOnHand" * 100 * ${scale} < "rop" * ${value}
      GROUP BY 1
      ORDER BY count DESC, label ASC
      LIMIT 8
    `),
    prisma.$queryRaw<Array<{ label: string; count: bigint }>>(Prisma.sql`
      SELECT "brandName" AS label, COUNT(*)::bigint AS count
      FROM "OsfWorkingItem"
      WHERE "companyId" = ${companyId}
        AND "stockOnHand" IS NOT NULL
        AND "rop" IS NOT NULL
        AND "rop" > 0
        AND "stockOnHand" * 100 * ${scale} < "rop" * ${value}
      GROUP BY "brandName"
      ORDER BY count DESC, "brandName" ASC
      LIMIT 8
    `),
    prisma.$queryRaw<Array<{ bucket: string; count: bigint }>>(Prisma.sql`
      SELECT bucket, COUNT(*)::bigint AS count
      FROM (
        SELECT
          CASE
            WHEN "stockOnHand" IS NULL OR "rop" IS NULL OR "rop" <= 0 THEN 'unknown'
            WHEN ("stockOnHand" * 100) / "rop" < 25 THEN '0–25%'
            WHEN ("stockOnHand" * 100) / "rop" < 50 THEN '25–50%'
            WHEN ("stockOnHand" * 100) / "rop" < 70 THEN '50–70%'
            WHEN ("stockOnHand" * 100) / "rop" < 100 THEN '70–100%'
            ELSE '100%+'
          END AS bucket
        FROM "OsfWorkingItem"
        WHERE "companyId" = ${companyId}
      ) AS coverage
      GROUP BY bucket
    `),
    prisma.cosmoSyncState.findUnique({
      where: { companyId_purpose: { companyId, purpose: "OSF_WORKING_SET" } },
      select: {
        lastSuccessAt: true,
        lastItemCount: true,
        lastErrorCode: true,
      },
    }),
  ]);

  const bucketOrder = ["0–25%", "25–50%", "50–70%", "70–100%", "100%+", "unknown"];
  const bucketMap = new Map(
    bucketRows.map((row) => [row.bucket, Number(row.count)]),
  );

  return {
    thresholdPct: threshold.text,
    totalItems,
    belowThreshold: Number(belowThreshold[0]?.count ?? 0),
    atOrAboveThreshold: Number(atOrAboveThreshold[0]?.count ?? 0),
    unknownCoverage: Number(unknownCoverage[0]?.count ?? 0),
    zeroRop,
    missingStock,
    belowReorderQtySum: belowQtyRows[0]?.sum ?? "0",
    priorityBelow: priorityRows.map((row) => ({
      label: row.label,
      count: Number(row.count),
    })),
    brandBelow: brandRows.map((row) => ({
      label: row.label,
      count: Number(row.count),
    })),
    coverageBuckets: bucketOrder.map((label) => ({
      label: label === "unknown" ? "Unknown / N/A" : label,
      count: bucketMap.get(label) ?? 0,
    })),
    sync: sync
      ? {
          lastSuccessAt: sync.lastSuccessAt?.toISOString() ?? null,
          lastItemCount: sync.lastItemCount,
          lastErrorCode: sync.lastErrorCode,
        }
      : null,
  };
}
