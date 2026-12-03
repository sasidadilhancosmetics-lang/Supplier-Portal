import "server-only";

import { requireSupplier } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import {
  formatBoardSendBrandLabel,
  resolveBoardSendGroup,
} from "@/lib/osf-board/send-batch";

import { REQUEST_PAGE_SIZE } from "./constants";
import { RequestDomainError } from "./errors";
import { supplierRequestListQuerySchema } from "./schema";

export async function listSupplierRequestsForSupplier(rawQuery: {
  status?: string;
  page?: string | number;
}) {
  const user = await requireSupplier();
  const parsed = supplierRequestListQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new RequestDomainError("VALIDATION", "Invalid filters.");
  }

  const companyId = user.companyId;
  const supplierId = user.supplierId!;
  const statusFilter = parsed.data.status;
  const listAll = !statusFilter || statusFilter === "ALL";

  const actionRequiredIds =
    statusFilter === "ACTION_REQUIRED"
      ? await loadActionRequiredRequestIds(companyId, supplierId)
      : null;

  const where =
    statusFilter === "ACTION_REQUIRED"
      ? {
          companyId,
          supplierId,
          id: { in: actionRequiredIds!.length ? actionRequiredIds! : ["__none__"] },
        }
      : {
          companyId,
          supplierId,
          ...(!listAll && statusFilter
            ? { status: statusFilter as never }
            : {}),
        };

  const [total, rows] = await prisma.$transaction([
    prisma.supplierRequest.count({ where }),
    prisma.supplierRequest.findMany({
      where,
      orderBy: [{ sentAt: "desc" }, { createdAt: "desc" }],
      skip: (parsed.data.page - 1) * REQUEST_PAGE_SIZE,
      take: REQUEST_PAGE_SIZE * 3,
      select: {
        id: true,
        status: true,
        responseDeadline: true,
        sentAt: true,
        respondedAt: true,
        brand: { select: { id: true, name: true } },
        requirement: { select: { notes: true, title: true } },
        _count: { select: { items: true } },
      },
    }),
  ]);

  const counterPendingIds = await loadCounterPendingRequestIds(
    companyId,
    supplierId,
    rows.map((row) => row.id),
  );

  type ListRow = {
    id: string;
    status: string;
    brand: { id: string; name: string };
    itemCount: number;
    responseDeadline: Date | null;
    sentAt: Date | null;
    respondedAt: Date | null;
    actionRequired: boolean;
    hasPendingCounter: boolean;
    href: string;
  };

  const grouped = new Map<string, ListRow & { brandNames: string[] }>();
  for (const row of rows) {
    const hasCounter = counterPendingIds.has(row.id);
    const resolved = resolveBoardSendGroup({
      id: row.id,
      sentAt: row.sentAt,
      requirement: row.requirement,
    });
    const existing = grouped.get(resolved.groupKey);
    if (!existing) {
      grouped.set(resolved.groupKey, {
        id: resolved.batchId ? `batch:${resolved.batchId}` : row.id,
        status: row.status,
        brand: row.brand,
        brandNames: [row.brand.name],
        itemCount: row._count.items,
        responseDeadline: row.responseDeadline,
        sentAt: row.sentAt,
        respondedAt: row.respondedAt,
        actionRequired:
          hasCounter ||
          row.status === "NEW" ||
          row.status === "PARTIALLY_RESPONDED",
        hasPendingCounter: hasCounter,
        href: resolved.href,
      });
      continue;
    }
    existing.brandNames.push(row.brand.name);
    existing.itemCount += row._count.items;
    existing.hasPendingCounter = existing.hasPendingCounter || hasCounter;
    existing.actionRequired =
      existing.actionRequired ||
      hasCounter ||
      row.status === "NEW" ||
      row.status === "PARTIALLY_RESPONDED";
    if (row.status === "PARTIALLY_RESPONDED") {
      existing.status = "PARTIALLY_RESPONDED";
    }
    if (
      row.responseDeadline &&
      (!existing.responseDeadline ||
        row.responseDeadline < existing.responseDeadline)
    ) {
      existing.responseDeadline = row.responseDeadline;
    }
    if (row.sentAt && (!existing.sentAt || row.sentAt > existing.sentAt)) {
      existing.sentAt = row.sentAt;
    }
  }

  const items = [...grouped.values()]
    .slice(0, REQUEST_PAGE_SIZE)
    .map((row) => ({
      id: row.id,
      status: row.status,
      brand: {
        id: row.brand.id,
        name: formatBoardSendBrandLabel(row.brandNames),
      },
      itemCount: row.itemCount,
      responseDeadline: row.responseDeadline,
      sentAt: row.sentAt,
      respondedAt: row.respondedAt,
      actionRequired: row.actionRequired,
      hasPendingCounter: row.hasPendingCounter,
      href: row.href,
    }));

  return {
    items,
    total,
    page: parsed.data.page,
    pageSize: REQUEST_PAGE_SIZE,
    pageCount: Math.max(1, Math.ceil(total / REQUEST_PAGE_SIZE)),
    status: parsed.data.status ?? null,
  };
}

async function loadCounterPendingRequestIds(
  companyId: string,
  supplierId: string,
  requestIds: string[],
) {
  if (requestIds.length === 0) return new Set<string>();

  const counters = await prisma.priceAgreement.findMany({
    where: {
      companyId,
      supplierId,
      status: "COUNTER_PENDING",
      availabilityOffer: {
        requestItem: { supplierRequestId: { in: requestIds } },
      },
    },
    select: {
      availabilityOffer: {
        select: {
          requestItem: { select: { supplierRequestId: true } },
        },
      },
    },
  });

  return new Set(
    counters.map(
      (row) => row.availabilityOffer.requestItem.supplierRequestId,
    ),
  );
}

async function loadActionRequiredRequestIds(
  companyId: string,
  supplierId: string,
) {
  const [open, counters] = await Promise.all([
    prisma.supplierRequest.findMany({
      where: {
        companyId,
        supplierId,
        status: { in: ["NEW", "PARTIALLY_RESPONDED"] },
      },
      select: { id: true },
    }),
    prisma.priceAgreement.findMany({
      where: {
        companyId,
        supplierId,
        status: "COUNTER_PENDING",
      },
      select: {
        availabilityOffer: {
          select: {
            requestItem: { select: { supplierRequestId: true } },
          },
        },
      },
    }),
  ]);

  const ids = new Set<string>();
  for (const row of open) ids.add(row.id);
  for (const row of counters) {
    ids.add(row.availabilityOffer.requestItem.supplierRequestId);
  }
  return [...ids];
}
