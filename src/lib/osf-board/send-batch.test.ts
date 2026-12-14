import { describe, expect, it } from "vitest";

import {
  boardSendBatchNote,
  formatBoardSendBrandLabel,
  legacyBoardSendBatchId,
  parseBoardSendBatchId,
  parseLegacyBoardSendBatchBucket,
  resolveBoardSendGroup,
  rollupBoardSendBatchStatus,
} from "./send-batch";

describe("board send batch helpers", () => {
  it("round-trips batch ids through requirement notes", () => {
    expect(parseBoardSendBatchId(boardSendBatchNote("abc123"))).toBe("abc123");
    expect(parseBoardSendBatchId("other")).toBeNull();
    expect(parseBoardSendBatchId(null)).toBeNull();
  });

  it("formats brand labels for supplier inbox cards", () => {
    expect(formatBoardSendBrandLabel(["Acnes"])).toBe("Acnes");
    expect(formatBoardSendBrandLabel(["Acnes", "AXIS-Y"])).toBe("Acnes · AXIS-Y");
    expect(formatBoardSendBrandLabel(["Acnes", "AXIS-Y", "Buddy"])).toBe(
      "Acnes · +2 brands",
    );
  });

  it("rolls up mixed brand statuses for a batch card", () => {
    expect(rollupBoardSendBatchStatus(["NEW", "NEW"])).toBe("NEW");
    expect(rollupBoardSendBatchStatus(["RESPONDED", "RESPONDED"])).toBe("RESPONDED");
    expect(rollupBoardSendBatchStatus(["NEW", "RESPONDED"])).toBe("PARTIALLY_RESPONDED");
    expect(rollupBoardSendBatchStatus(["RESPONDED", "PARTIALLY_RESPONDED"])).toBe(
      "PARTIALLY_RESPONDED",
    );
  });

  it("groups older OSF board sends by sentAt window when notes are missing", () => {
    const sentAt = new Date("2026-12-02T10:00:03.000Z");
    const legacyId = legacyBoardSendBatchId(sentAt);
    expect(parseLegacyBoardSendBatchBucket(legacyId)).toBe(
      Math.floor(sentAt.getTime() / 10_000) * 10_000,
    );

    const a = resolveBoardSendGroup({
      id: "sr_a",
      sentAt,
      requirement: { notes: null, title: "OSF board · Acnes" },
    });
    const b = resolveBoardSendGroup({
      id: "sr_b",
      sentAt: new Date("2026-12-02T10:00:08.000Z"),
      requirement: { notes: null, title: "OSF board · AXIS-Y" },
    });
    expect(a.groupKey).toBe(b.groupKey);
    expect(a.href).toBe(`/supplier/requests/batch/${legacyId}`);
    expect(legacyId.startsWith("legacy-")).toBe(true);
    expect(parseLegacyBoardSendBatchBucket(`legacy:${legacyId.slice("legacy-".length)}`)).toBe(
      parseLegacyBoardSendBatchBucket(legacyId),
    );
  });
});
