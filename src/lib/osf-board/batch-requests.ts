import "server-only";

import { requireSupplier } from "@/lib/auth/guards";
import {
  BOARD_SEND_LEGACY_WINDOW_MS,
  boardSendBatchNote,
  formatBoardSendBrandLabel,
  parseLegacyBoardSendBatchBucket,
} from "@/lib/osf-board/send-batch";
import { prisma } from "@/lib/db";
import { getSupplierRequestForSupplier } from "@/lib/requests/availability";
import { RequestDomainError } from "@/lib/requests/errors";

export async function getBoardSendBatchForSupplier(batchId: string) {
  const user = await requireSupplier();
  const supplierId = user.supplierId!;
  const trimmed = decodeURIComponent(batchId.trim());
  if (!trimmed) {
    throw new RequestDomainError("NOT_FOUND", "Request batch not found.");
  }

  const legacyBucket = parseLegacyBoardSendBatchBucket(trimmed);
  const rows =
    legacyBucket != null
      ? await prisma.supplierRequest.findMany({
          where: {
            companyId: user.companyId,
            supplierId,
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
            companyId: user.companyId,
            supplierId,
            requirement: { notes: boardSendBatchNote(trimmed) },
          },
          orderBy: [{ brand: { name: "asc" } }, { createdAt: "asc" }],
          select: { id: true },
        });

  if (!rows.length) {
    throw new RequestDomainError("NOT_FOUND", "Request batch not found.");
  }

  const requests = [];
  for (const row of rows) {
    requests.push(await getSupplierRequestForSupplier(row.id));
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
  const status = requests.some((request) => request.status === "PARTIALLY_RESPONDED")
    ? "PARTIALLY_RESPONDED"
    : requests.every((request) => request.status === "RESPONDED")
      ? "RESPONDED"
      : requests[0]?.status ?? "NEW";

  return {
    batchId: trimmed,
    title: formatBoardSendBrandLabel(brandNames),
    itemCount,
    status,
    responseDeadline: earliestDeadline,
    requests,
  };
}
