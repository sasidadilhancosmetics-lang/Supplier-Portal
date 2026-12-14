import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";

import { OsfBoardCard } from "@/components/staff/osf-board-card";
import { OsfBoardSyncButton } from "@/components/staff/osf-board-sync-button";
import { buttonVariants } from "@/components/ui/button";
import { formatDateTime } from "@/lib/dates";
import { OSF_PRIORITY_STATUSES } from "@/lib/osf-board/osf-priorities";
import { listOsfBoard } from "@/lib/osf-board/queries";
import { rethrowPageAuthError } from "@/lib/auth/page";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "OSF board",
  description: "Filter Cosmo OSF items and send supplier requests.",
};
export const instant = false;

async function Board({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  let model: Awaited<ReturnType<typeof listOsfBoard>>;
  try {
    model = await listOsfBoard(params);
  } catch (error) {
    rethrowPageAuthError(error);
    console.error("osf_board_page_load_failed", {
      event: "osf_board_page_load_failed",
      type: error instanceof Error ? error.name : "unknown",
    });
    return (
      <p role="alert" className="text-sm text-destructive">
        Unable to load the OSF board. Try Reload, or open OSF Imports.
      </p>
    );
  }

  const pageHref = (page: number) =>
    `/staff/osf?${new URLSearchParams({
      q: model.q,
      brandId: model.brandId,
      supplierId: model.supplierId,
      priority: model.priority,
      coveragePct: model.coveragePct,
      page: String(page),
    })}`;

  return (
      <div className="space-y-6 pb-24">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            {model.sync?.lastSuccessAt ? (
              <p className="text-sm text-muted-foreground">
                Last OSF update {formatDateTime(model.sync.lastSuccessAt)}
                {model.sync.lastItemCount != null ? ` · ${model.sync.lastItemCount} lines` : ""}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground" role="status">
                Board is empty. Upload a Cosmo OSF .xlsx on OSF Imports, or use Cosmo Send.
              </p>
            )}
            {model.sync?.lastErrorCode ? (
              <p role="alert" className="text-sm text-destructive">
                Last board refresh error: {model.sync.lastErrorCode}. Rows below may
                still be usable — re-Send from Cosmo or upload OSF .xlsx to refresh.
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <OsfBoardSyncButton lastSyncedAt={model.sync?.lastSuccessAt ?? null} />
            <Link
              href="/staff/osf-imports"
              prefetch={false}
              className={cn(
                buttonVariants({
                  variant: "outline",
                  className: "min-h-11 justify-center no-underline",
                }),
              )}
            >
              Upload / OSF Imports
            </Link>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          Sync board gets the latest stock and reorder quantities from Cosmo OS.
        </p>
        <p className="text-sm text-muted-foreground">
          Tap ADD to collect items (supplier optional on the card). Open the bottom-right bucket to choose suppliers and send.
        </p>

        <Form action="/staff/osf" className="flex flex-wrap items-end gap-3 rounded-lg border p-4">
          <label className="grid gap-1 text-sm">
            Search
            <input name="q" placeholder="SKU, barcode, name" defaultValue={model.q} maxLength={100} className="min-h-11 rounded-md border bg-background px-3" />
          </label>
          <label className="grid gap-1 text-sm">
            Brand
            <select name="brandId" defaultValue={model.brandId} className="min-h-11 rounded-md border bg-background px-3">
              <option value="">All brands</option>
              {model.brands.map((brand) => (
                <option key={brand.id} value={brand.id}>{brand.name}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Open requests
            <select name="supplierId" defaultValue={model.supplierId} className="min-h-11 rounded-md border bg-background px-3">
              <option value="">Any item</option>
              {model.suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>Requested from {supplier.name}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Priority
            <select name="priority" defaultValue={model.priority} className="min-h-11 rounded-md border bg-background px-3">
              <option value="">All priorities (excl. Discontinue)</option>
              {OSF_PRIORITY_STATUSES.map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Max stock / ROP %
            <input
              name="coveragePct"
              defaultValue={model.coveragePct}
              placeholder="optional"
              inputMode="decimal"
              className="min-h-11 w-28 rounded-md border bg-background px-3"
            />
          </label>
          <button type="submit" className="min-h-11 rounded-md border px-3 text-sm">
            Apply filters
          </button>
          {model.q || model.brandId || model.supplierId || model.priority || model.coveragePct || model.page > 1 ? (
            <Link
              href="/staff/osf"
              className="inline-flex min-h-11 items-center rounded-md border px-3 text-sm"
            >
              Clear filters
            </Link>
          ) : null}
        </Form>

        <p className="text-sm text-muted-foreground">
          {model.matchingLabel}
        </p>

        {!model.items.length ? (
          <p role="status">
            {model.sync?.lastSuccessAt
              ? "No OSF board items match these filters. Clear a filter and try again."
              : "Board is empty. Open Upload / OSF Imports to load a Cosmo OSF .xlsx."}
          </p>
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {model.items.map((item) => (
              <li key={item.id} className="min-w-0">
                <OsfBoardCard item={item} />
              </li>
            ))}
          </ul>
        )}

        {model.page > 1 || model.hasMore ? (
          <nav aria-label="OSF board pages" className="flex gap-4">
            {model.page > 1 ? <Link className="min-h-11 underline" href={pageHref(model.page - 1)} prefetch={false}>Previous</Link> : null}
            {model.hasMore ? <Link className="min-h-11 underline" href={pageHref(model.page + 1)} prefetch={false}>Next</Link> : null}
          </nav>
        ) : null}
      </div>
  );
}

export default function OsfBoardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  return (
    <div className="flex flex-col gap-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">OSF board</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Filter by brand / OSF priority / stock coverage, allocate to mapped suppliers, and send Portal requests. Upload Cosmo OSF spreadsheets from OSF Imports. Purchasing continues from this board (requests → PO → delivery → receipt).
        </p>
      </header>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading OSF board…</p>}>
        <Board searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
