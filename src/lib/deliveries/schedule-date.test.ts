import { describe, expect, it } from "vitest";

import { isPastPortalCalendarDate, todayCalendarDateInPortalTz } from "@/lib/dates";

import { plannedDeliveryAtFromExpectedDates } from "./planned-from-expected";
import { scheduleDeliveryInputSchema } from "./schema";

describe("schedule delivery dates", () => {
  it("accepts schedule input without a client planned date", () => {
    const parsed = scheduleDeliveryInputSchema.safeParse({
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
      purchaseOrderId: "po_1",
      confirmed: true,
      lines: [{ orderItemId: "oi_1", quantity: "4" }],
    });
    expect(parsed.success).toBe(true);
  });

  it("still accepts a legacy client planned date", () => {
    const today = todayCalendarDateInPortalTz();
    const parsed = scheduleDeliveryInputSchema.safeParse({
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
      purchaseOrderId: "po_1",
      plannedDeliveryAt: today,
      confirmed: true,
      lines: [{ orderItemId: "oi_1", quantity: "4" }],
    });
    expect(parsed.success).toBe(true);
  });

  it("marks calendar days before today as past", () => {
    expect(isPastPortalCalendarDate("2020-01-01")).toBe(true);
    expect(isPastPortalCalendarDate(todayCalendarDateInPortalTz())).toBe(false);
  });

  it("derives planned day from earliest expected line date", () => {
    expect(
      plannedDeliveryAtFromExpectedDates(
        [
          new Date(Date.UTC(2099, 5, 10)),
          new Date(Date.UTC(2099, 5, 1)),
          null,
        ],
        "2099-01-01",
      ),
    ).toBe("2099-06-01");
  });

  it("clamps a past expected date up to today", () => {
    expect(
      plannedDeliveryAtFromExpectedDates(
        [new Date(Date.UTC(2020, 0, 15))],
        "2026-12-14",
      ),
    ).toBe("2026-12-14");
  });
});
