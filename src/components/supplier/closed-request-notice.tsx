import { AvailabilityResponseSummary } from "@/components/supplier/availability-response-summary";

type Items = Parameters<typeof AvailabilityResponseSummary>[0]["items"];

/** Read-only view once the company has closed (withdrawn) a request. */
export function ClosedRequestNotice({ items }: { items: Items }) {
  return (
    <div className="flex flex-col gap-4">
      <p
        role="status"
        className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm"
      >
        The company closed this request. No reply is needed.
      </p>
      <AvailabilityResponseSummary items={items} />
    </div>
  );
}
