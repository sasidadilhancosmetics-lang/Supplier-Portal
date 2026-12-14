import { toCalendarDateInputValue } from "@/lib/dates";

/**
 * Planned delivery day for schedule: earliest expected line date.
 * Past expected dates clamp to today so scheduling is not blocked.
 */
export function plannedDeliveryAtFromExpectedDates(
  expectedDates: Array<Date | string | null | undefined>,
  todayYmd: string,
): string | null {
  const values = expectedDates
    .map((value) => toCalendarDateInputValue(value))
    .filter((value) => value.length > 0)
    .sort();
  if (!values.length) return null;
  const earliest = values[0]!;
  return earliest < todayYmd ? todayYmd : earliest;
}
