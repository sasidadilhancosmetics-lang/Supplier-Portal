/** Marker stored on Requirement.notes for one OSF board Send click. */
export const BOARD_SEND_BATCH_NOTE_PREFIX = "boardSendBatch:";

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

export function formatBoardSendBrandLabel(brandNames: string[]): string {
  const unique = [...new Set(brandNames.map((name) => name.trim()).filter(Boolean))];
  if (!unique.length) return "OSF board";
  if (unique.length === 1) return unique[0]!;
  if (unique.length === 2) return `${unique[0]} · ${unique[1]}`;
  return `${unique[0]} · +${unique.length - 1} brands`;
}
