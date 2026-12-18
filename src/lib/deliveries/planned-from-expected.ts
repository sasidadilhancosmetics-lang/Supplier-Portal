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

/**
 * Splits lines into one group per planned day (past dates clamp to today).
 * Returns null when any line has no expected date, so the supplier schedules by hand.
 */
export function groupLinesByPlannedDay<T extends { expectedAt: Date | string | null | undefined }>(
  lines: T[],
  todayYmd: string,
): Map<string, T[]> | null {
  const groups = new Map<string, T[]>()
  for (const line of lines) {
    const day = plannedDeliveryAtFromExpectedDates([line.expectedAt], todayYmd)
    if (!day) return null
    groups.set(day, [...(groups.get(day) ?? []), line])
  }
  return groups
}
