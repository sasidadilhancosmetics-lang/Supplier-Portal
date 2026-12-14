/** Marker stored on Requirement.notes for one OSF board Send click. */
export const BOARD_SEND_BATCH_NOTE_PREFIX = "boardSendBatch:";

/** Legacy inbox grouping when older board sends have no batch note.
 * Use hyphen (not `:`) so `/supplier/requests/batch/[batchId]` routes cleanly. */
export const BOARD_SEND_LEGACY_PREFIX = "legacy-";
/** Older links may still use a colon; accept both when resolving. */
const BOARD_SEND_LEGACY_PREFIX_ALIASES = ["legacy-", "legacy:"] as const;
export const BOARD_SEND_LEGACY_WINDOW_MS = 10_000;

export function boardSendBatchNote(batchId: string): string {
  return `${BOARD_SEND_BATCH_NOTE_PREFIX}${batchId}`;
}

export function parseBoardSendBatchId(notes: string | null | undefined): string | null {
  if (!notes) return null;
  const trimmed = notes.trim();
  if (!trimmed.startsWith(BOARD_SEND_BATCH_NOTE_PREFIX)) return null;
  const id = trimmed.slice(BOARD_SEND_BATCH_NOTE_PREFIX.length).trim();
  return id.length > 0 ? id : null;
}

export function isOsfBoardRequirementTitle(title: string | null | undefined): boolean {
  return Boolean(title?.trim().toLowerCase().startsWith("osf board"));
}

export function legacyBoardSendBatchId(sentAt: Date): string {
  const bucket =
    Math.floor(sentAt.getTime() / BOARD_SEND_LEGACY_WINDOW_MS) *
    BOARD_SEND_LEGACY_WINDOW_MS;
  return `${BOARD_SEND_LEGACY_PREFIX}${bucket}`;
}

export function parseLegacyBoardSendBatchBucket(batchId: string): number | null {
  const decoded = decodeURIComponent(batchId.trim());
  for (const prefix of BOARD_SEND_LEGACY_PREFIX_ALIASES) {
    if (!decoded.startsWith(prefix)) continue;
    const value = Number(decoded.slice(prefix.length));
    return Number.isFinite(value) ? value : null;
  }
  return null;
}

export function resolveBoardSendGroup(row: {
  id: string;
  sentAt: Date | null;
  requirement: { notes: string | null; title: string | null };
}): { groupKey: string; href: string; batchId: string | null } {
  const batchId = parseBoardSendBatchId(row.requirement.notes);
  if (batchId) {
    return {
      groupKey: `batch:${batchId}`,
      href: `/supplier/requests/batch/${batchId}`,
      batchId,
    };
  }
  if (row.sentAt && isOsfBoardRequirementTitle(row.requirement.title)) {
    const legacyId = legacyBoardSendBatchId(row.sentAt);
    return {
      groupKey: `batch:${legacyId}`,
      href: `/supplier/requests/batch/${legacyId}`,
      batchId: legacyId,
    };
  }
  return {
    groupKey: `req:${row.id}`,
    href: `/supplier/requests/${row.id}`,
    batchId: null,
  };
}

export function formatBoardSendBrandLabel(brandNames: string[]): string {
  const unique = [...new Set(brandNames.map((name) => name.trim()).filter(Boolean))];
  if (!unique.length) return "OSF board";
  if (unique.length === 1) return unique[0]!;
  if (unique.length === 2) return `${unique[0]} · ${unique[1]}`;
  return `${unique[0]} · +${unique.length - 1} brands`;
}

/** Rolled-up status for one board-send batch card (staff or supplier). */
export function rollupBoardSendBatchStatus(statuses: string[]): string {
  if (!statuses.length) return "NEW";
  if (statuses.some((status) => status === "PARTIALLY_RESPONDED")) {
    return "PARTIALLY_RESPONDED";
  }
  if (statuses.every((status) => status === "RESPONDED")) {
    return "RESPONDED";
  }
  if (
    statuses.some((status) => status === "RESPONDED") &&
    statuses.some((status) => status === "NEW")
  ) {
    return "PARTIALLY_RESPONDED";
  }
  return statuses[0]!;
}
