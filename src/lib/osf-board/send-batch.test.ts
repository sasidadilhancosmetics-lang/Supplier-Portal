import { describe, expect, it } from "vitest";

import {
  boardSendBatchNote,
  formatBoardSendBrandLabel,
  parseBoardSendBatchId,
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
});
