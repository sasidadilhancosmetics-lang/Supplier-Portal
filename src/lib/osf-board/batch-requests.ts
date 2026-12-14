import "server-only";

import { requireStaffPermission, requireSupplier } from "@/lib/auth/guards";
import {
  BOARD_SEND_LEGACY_WINDOW_MS,
  boardSendBatchNote,
  formatBoardSendBrandLabel,
  parseLegacyBoardSendBatchBucket,
  rollupBoardSendBatchStatus,
} from "@/lib/osf-board/send-batch";
import { prisma } from "@/lib/db";
import { getSupplierRequestForSupplier } from "@/lib/requests/availability";
import { getCompanySupplierRequest } from "@/lib/requests/company-queries";
import { RequestDomainError } from "@/lib/requests/errors";

async function findBatchRequestIds(args: {
  companyId: string;
  supplierId: string;
  batchId: string;
}) {
  const trimmed = decodeURIComponent(args.batchId.trim());
  if (!trimmed) {
    throw new RequestDomainError("NOT_FOUND", "Request batch not found.");
  }

  const legacyBucket = parseLegacyBoardSendBatchBucket(trimmed);
  const rows =
    legacyBucket != null
      ? await prisma.supplierRequest.findMany({
          where: {
            companyId: args.companyId,
            supplierId: args.supplierId,
            sentAt: {
              gte: new Date(legacyBucket),
              lt: new Date(legacyBucket + BOARD_SEND_LEGACY_WINDOW_MS),
            },
            requirement: {
              title: { startsWith: "OSF board", mode: "insensitive" },
            },
          },
          orderBy: [{ brand: { name: "asc" } }, { createdAt: "asc" }],
          select: { id: true },
        })
      : await prisma.supplierRequest.findMany({
          where: {
            companyId: args.companyId,
            supplierId: args.supplierId,
            requirement: { notes: boardSendBatchNote(trimmed) },
          },
          orderBy: [{ brand: { name: "asc" } }, { createdAt: "asc" }],
          select: { id: true },
        });

  if (!rows.length) {
    throw new RequestDomainError("NOT_FOUND", "Request batch not found.");
  }

  return { batchId: trimmed, ids: rows.map((row) => row.id) };
}

export async function getBoardSendBatchForSupplier(batchId: string) {
  const user = await requireSupplier();
  const supplierId = user.supplierId!;
  const { batchId: trimmed, ids } = await findBatchRequestIds({
    companyId: user.companyId,
    supplierId,
    batchId,
  });

  const requests = [];
  for (const id of ids) {
    requests.push(await getSupplierRequestForSupplier(id));
  }

  const brandNames = requests.map((request) => request.brand.name);
  const itemCount = requests.reduce((sum, request) => sum + request.items.length, 0);
  const deadlines = requests
    .map((request) => request.responseDeadline)
    .filter((value): value is Date => value != null);
  const earliestDeadline =
    deadlines.length > 0
      ? deadlines.reduce((min, value) => (value < min ? value : min))
      : null;

  return {
    batchId: trimmed,
    title: formatBoardSendBrandLabel(brandNames),
    itemCount,
    status: rollupBoardSendBatchStatus(requests.map((request) => request.status)),
    responseDeadline: earliestDeadline,
    requests,
  };
}

/** Staff view of one board send to one supplier: brands → items. */
export async function getBoardSendBatchForCompany(batchId: string, supplierId: string) {
  const user = await requireStaffPermission("SEND_SUPPLIER_REQUEST");
  const trimmedSupplierId = supplierId.trim();
  if (!trimmedSupplierId) {
    throw new RequestDomainError("NOT_FOUND", "Request batch not found.");
  }

  const { batchId: trimmed, ids } = await findBatchRequestIds({
    companyId: user.companyId,
    supplierId: trimmedSupplierId,
    batchId,
  });

  const brands = [];
  for (const id of ids) {
    brands.push(await getCompanySupplierRequest(id));
  }

  const brandNames = brands.map((request) => request.brand.name);
  const itemCount = brands.reduce((sum, request) => sum + request.lines.length, 0);
  const deadlines = brands
    .map((request) => request.responseDeadline)
    .filter((value): value is Date => value != null);
  const earliestDeadline =
    deadlines.length > 0
      ? deadlines.reduce((min, value) => (value < min ? value : min))
      : null;
  const sentAts = brands
    .map((request) => request.sentAt)
    .filter((value): value is Date => value != null);
  const latestSent =
    sentAts.length > 0
      ? sentAts.reduce((max, value) => (value > max ? value : max))
      : null;

  return {
    batchId: trimmed,
    title: formatBoardSendBrandLabel(brandNames),
    itemCount,
    status: rollupBoardSendBatchStatus(brands.map((request) => request.status)),
    responseDeadline: earliestDeadline,
    sentAt: latestSent,
    supplier: brands[0]!.supplier,
    brands,
  };
}
