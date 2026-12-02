import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";

import {
  OsfBoardBucketCheckbox,
  OsfBoardBucketProvider,
} from "@/components/staff/osf-board-bucket";
import { OsfBoardClient } from "@/components/staff/osf-board-client";
import { OsfBoardSyncButton } from "@/components/staff/osf-board-sync-button";
import { ProductPhoto } from "@/components/staff/product-photo";
import { formatCataloguePrice } from "@/lib/supplier/catalogue-price-format";
import { formatDateTime } from "@/lib/dates";
import { OSF_PRIORITY_STATUSES } from "@/lib/osf-board/osf-priorities";
import { listOsfBoard } from "@/lib/osf-board/queries";
import { rethrowPageAuthError } from "@/lib/auth/page";

export const metadata: Metadata = {
  title: "OSF board",
  description: "Filter Cosmo OSF items and send supplier requests.",
};
export const instant = false;

const priceLabels = [
  ["standard", "Standard"],
  ["ogf", "OGF"],
  ["gcc", "GCC"],
  ["discount", "Discount"],
  ["compareAt", "Compare-at"],
] as const;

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
      priority: model.priority,
      coveragePct: model.coveragePct,
      page: String(page),
    })}`;

  return (
    <OsfBoardBucketProvider companyId={model.companyId}>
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
          <div className="flex flex-wrap items-start gap-3">
            <OsfBoardSyncButton />
            <Link href="/staff/osf-imports" className="inline-flex min-h-11 items-center text-sm underline">
              Upload / OSF Imports
            </Link>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          ERP stock and priorities are live only when Cosmo Generate/Send runs. Portal does not call ERP.
          <span className="block sm:inline sm:before:content-['\00a0']">
            Sync board rebuilds from the last Cosmo Send already stored here.
          </span>
        </p>
        <p className="text-sm text-muted-foreground">
          Select multiple items into the bucket to assign suppliers and send together, or use Load suppliers on one card.
        </p>

        <Form action="/staff/osf" className="flex flex-wrap items-end gap-3 rounded-lg border p-4">
          <label className="grid gap-1 text-sm">
            Search
            <input name="q" defaultValue={model.q} maxLength={100} className="min-h-11 rounded-md border bg-background px-3" />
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
          {model.q || model.brandId || model.priority || model.coveragePct || model.page > 1 ? (
            <Link
              href="/staff/osf"
              className="inline-flex min-h-11 items-center rounded-md border px-3 text-sm"
            >
              Clear filters
            </Link>
          ) : null}
        </Form>

        <p className="text-sm text-muted-foreground">
          {model.totalMatching} matching item{model.totalMatching === 1 ? "" : "s"}
        </p>

        {!model.items.length ? (
          <p role="status">
            {model.sync?.lastSuccessAt
              ? "No OSF board items match these filters. Clear Max stock / ROP % or Priority and try again."
              : "Board is empty. Open Upload / OSF Imports to load a Cosmo OSF .xlsx."}
          </p>
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {model.items.map((item) => {
              const prices = priceLabels.filter(([key]) => item.prices[key] != null);
              return (
                <li key={item.id} className="flex h-full min-w-0 flex-col rounded-lg border p-4">
                  <div className="flex min-w-0 flex-1 flex-col gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <ProductPhoto url={item.photo ?? undefined} alt={item.name} />
                      <div className="min-w-0 flex-1">
                        <h2 className="text-sm font-semibold leading-snug [overflow-wrap:anywhere]">
                          {item.name}
                        </h2>
                        <p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                          {item.brandName} · {item.sku}
                          {item.erp1Priority || item.erp2Priority
                            ? ` · Priority ${[item.erp1Priority, item.erp2Priority].filter(Boolean).join(" / ")}`
                            : ""}
                        </p>
                      </div>
                    </div>
                    <OsfBoardBucketCheckbox
                      item={{
                        workingItemId: item.id,
                        sku: item.sku,
                        name: item.name,
                        brandName: item.brandName,
                        reorderQty: item.reorderQty,
                        productId: item.productId,
                      }}
                    />
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                      <div>
                        <dt className="text-xs text-muted-foreground">Reorder qty</dt>
                        <dd className="tabular-nums font-medium">{item.reorderQty}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">ROP</dt>
                        <dd className="tabular-nums font-medium">{item.rop ?? "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Stock</dt>
                        <dd className="tabular-nums font-medium">{item.stockOnHand ?? "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Coverage</dt>
                        <dd className="tabular-nums font-medium">{item.coverageLabel}</dd>
                      </div>
                    </dl>
                    {prices.length ? (
                      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-xs">
                        {prices.map(([key, label]) => (
                          <div key={key} className="contents">
                            <dt className="text-muted-foreground">{label}</dt>
                            <dd className="tabular-nums">
                              {formatCataloguePrice({ unitPrice: item.prices[key]!, moq: null })}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <p className="text-xs text-muted-foreground">No company prices on catalogue yet.</p>
                    )}
                    <p>
                      <Link
                        href={`/staff/osf/purchase-history/${encodeURIComponent(item.sku)}`}
                        className="inline-flex min-h-11 items-center text-sm underline"
                      >
                        Purchase history
                      </Link>
                    </p>
                    <div className="mt-auto">
                      <OsfBoardClient
                        workingItemId={item.id}
                        sku={item.sku}
                        reorderQty={item.reorderQty}
                        productId={item.productId}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {model.page > 1 || model.hasMore ? (
          <nav aria-label="OSF board pages" className="flex gap-4">
            {model.page > 1 ? <Link className="min-h-11 underline" href={pageHref(model.page - 1)}>Previous</Link> : null}
            {model.hasMore ? <Link className="min-h-11 underline" href={pageHref(model.page + 1)}>Next</Link> : null}
          </nav>
        ) : null}
      </div>
    </OsfBoardBucketProvider>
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
