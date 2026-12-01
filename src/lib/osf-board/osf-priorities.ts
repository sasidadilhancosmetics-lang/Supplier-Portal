/**
 * ERP1 / ERP2 priority labels from Cosmo OSF (Main sheet).
 * Used for Staff OSF board filter dropdown — not free text.
 */
export const OSF_PRIORITY_STATUSES = [
  "Top",
  "Low",
  "Newly added",
  "Discontinue",
] as const;

export type OsfPriorityStatus = (typeof OSF_PRIORITY_STATUSES)[number];

export function isOsfPriorityStatus(value: string): value is OsfPriorityStatus {
  return (OSF_PRIORITY_STATUSES as readonly string[]).includes(value);
}
