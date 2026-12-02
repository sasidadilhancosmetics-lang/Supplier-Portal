import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";

import { RequirementStatusBadge } from "@/components/staff/requirement-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { isAuthorizationError } from "@/lib/auth/errors";
import { PORTAL_DISPLAY_TIMEZONE } from "@/lib/dates";
import { isRequirementDomainError } from "@/lib/requirements/errors";
import { loadRequirementsIndexPage } from "@/lib/requirements/queries";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Requirements",
  description: "Draft and confirm purchasing requirements.",
};

export const instant = false;

type PageProps = {
  searchParams: Promise<{
    q?: string;
    status?: string;
    brandId?: string;
    page?: string;
  }>;
};

function formatDay(value: Date | null) {
  if (!value) return null;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: PORTAL_DISPLAY_TIMEZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(value);
}

function filterHref(args: {
  q?: string | null;
  status?: string | null;
  brandId?: string | null;
  page?: number;
}) {
  const params = new URLSearchParams();
  if (args.q) params.set("q", args.q);
  if (args.status) params.set("status", args.status);
  if (args.brandId) params.set("brandId", args.brandId);
  if (args.page && args.page > 1) params.set("page", String(args.page));
  const query = params.toString();
  return query ? `/staff/requirements?${query}` : "/staff/requirements";
}

function nextAction(status: string) {
  if (status === "DRAFT") {
    return { label: "Continue editing", hint: "Add items, then confirm" };
  }
  if (status === "CONFIRMED") {
    return { label: "Open", hint: "Distribute or allocate from here" };
  }
  return { label: "View", hint: "Read-only" };
}

function isOsfBoardTitle(title: string | null | undefined) {
  return Boolean(title?.trim().toLowerCase().startsWith("osf board"));
}

async function RequirementList({
  searchParams,
}: {
  searchParams: PageProps["searchParams"];
}) {
  const params = await searchParams;
  let result: Awaited<
    ReturnType<typeof loadRequirementsIndexPage>
  >["result"] | null = null;
  let brands: { id: string; name: string }[] = [];
  let errorMessage: string | null = null;

  try {
    ({ result, brands } = await loadRequirementsIndexPage(params));
  } catch (error) {
    if (isRequirementDomainError(error)) {
      errorMessage = error.message;
    } else if (isAuthorizationError(error)) {
      errorMessage = "You do not have permission to view requirements.";
    } else {
      console.error("[staff/requirements] load failed", error);
      errorMessage = "Unable to load requirements.";
    }
  }

  if (errorMessage || !result) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
      >
        {errorMessage ?? "Unable to load requirements."}
      </div>
    );
  }

  const statusTabs = [
    { value: "", label: "All" },
    { value: "DRAFT", label: "Drafts" },
    { value: "CONFIRMED", label: "Confirmed" },
    { value: "CANCELLED", label: "Cancelled" },
  ] as const;
  const activeStatus = result.status ?? "";

  return (
    <div className="flex flex-col gap-6">
      <div
        className="flex flex-wrap gap-2"
        role="tablist"
        aria-label="Requirement status"
      >
        {statusTabs.map((tab) => {
          const selected = activeStatus === tab.value;
          return (
            <Link
              key={tab.label}
              href={filterHref({
                q: result.q,
                status: tab.value || null,
                brandId: result.brandId,
              })}
              role="tab"
              aria-selected={selected}
              className={cn(
                buttonVariants({
                  variant: selected ? "default" : "outline",
                  className: "min-h-11",
                }),
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      <Form
        action="/staff/requirements"
        className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_10rem_12rem_auto] sm:items-end"
      >
        <input type="hidden" name="page" value="1" />
        {result.status ? <input type="hidden" name="status" value={result.status} /> : null}
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium text-muted-foreground">Search</span>
          <input
            name="q"
            defaultValue={result.q}
            placeholder="Title, notes, or id"
            className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm"
          />
        </label>
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium text-muted-foreground">Brand</span>
          <select
            name="brandId"
            defaultValue={result.brandId ?? ""}
            className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm"
          >
            <option value="">All brands</option>
            {brands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className={cn(
            buttonVariants({
              className: "min-h-11 w-full justify-center sm:col-start-4",
            }),
          )}
        >
          Apply
        </button>
        {(result.q || result.brandId) && (
          <Link
            href={filterHref({ status: result.status })}
            className="text-sm text-muted-foreground underline underline-offset-4 sm:col-span-4"
          >
            Clear search filters
          </Link>
        )}
      </Form>

      {result.items.length === 0 ? (
        <div
          role="status"
          className="rounded-xl border border-dashed bg-card px-6 py-12 text-center"
        >
          <p className="text-base font-medium">No requirements here</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Start a draft for a brand, confirm it, then send supplier requests.
            OSF board sends also create confirmed requirements you can open here.
          </p>
          <Link
            href="/staff/requirements/new"
            className={cn(
              buttonVariants({ className: "mt-6 min-h-11 justify-center" }),
            )}
          >
            New draft
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {result.items.map((row) => {
            const action = nextAction(row.status);
            const created = formatDay(row.createdAt);
            const confirmed = formatDay(row.confirmedAt);
            const fromBoard = isOsfBoardTitle(row.title);
            return (
              <li key={row.id}>
                <Link
                  href={`/staff/requirements/${row.id}`}
                  className="block rounded-xl border bg-card p-4 transition-colors duration-150 hover:border-primary/50 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-base font-semibold tracking-tight">
                          {row.title?.trim() || "Untitled requirement"}
                        </p>
                        <RequirementStatusBadge status={row.status} />
                        {fromBoard ? (
                          <span className="rounded-md bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground">
                            OSF board
                          </span>
                        ) : null}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {row.brand.name}
                        {" · "}
                        {row.itemCount} item{row.itemCount === 1 ? "" : "s"}
                        {created ? ` · Created ${created}` : ""}
                        {confirmed ? ` · Confirmed ${confirmed}` : ""}
                      </p>
                      <p className="text-xs text-muted-foreground">{action.hint}</p>
                    </div>
                    <span
                      className={cn(
                        buttonVariants({
                          variant: row.status === "DRAFT" ? "default" : "outline",
                          className:
                            "pointer-events-none min-h-11 w-full shrink-0 justify-center sm:w-auto",
                        }),
                      )}
                    >
                      {action.label}
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <p>
          Page {result.page} of {result.pageCount}
          {" · "}
          {result.total} total
        </p>
        <div className="flex gap-2">
          {result.page > 1 ? (
            <Link
              href={filterHref({
                q: result.q,
                status: result.status,
                brandId: result.brandId,
                page: result.page - 1,
              })}
              className={cn(
                buttonVariants({ variant: "outline", className: "min-h-11" }),
              )}
            >
              Previous
            </Link>
          ) : null}
          {result.page < result.pageCount ? (
            <Link
              href={filterHref({
                q: result.q,
                status: result.status,
                brandId: result.brandId,
                page: result.page + 1,
              })}
              className={cn(
                buttonVariants({ variant: "outline", className: "min-h-11" }),
              )}
            >
              Next
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function RequirementsPage({ searchParams }: PageProps) {
  return (
    <div className="flex flex-col gap-8">
      <div className="overflow-hidden rounded-2xl border bg-card">
        <div className="relative px-5 py-6 sm:px-8 sm:py-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_oklab,var(--primary)_18%,transparent),transparent_55%)]"
          />
          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl space-y-3">
              <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                Requirements
              </h1>
              <p className="text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
                Draft what you need, confirm it, then send suppliers and turn
                responses into purchase orders.
              </p>
              <ol className="flex flex-wrap gap-2 text-xs text-muted-foreground sm:text-sm">
                <li className="rounded-md border bg-background/70 px-2.5 py-1">
                  1. Draft
                </li>
                <li className="rounded-md border bg-background/70 px-2.5 py-1">
                  2. Confirm
                </li>
                <li className="rounded-md border bg-background/70 px-2.5 py-1">
                  3. Distribute
                </li>
              </ol>
            </div>
            <Link
              href="/staff/requirements/new"
              className={cn(
                buttonVariants({
                  className: "min-h-11 w-full justify-center sm:w-auto",
                }),
              )}
            >
              New draft
            </Link>
          </div>
        </div>
      </div>

      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">Loading requirements…</p>
        }
      >
        <RequirementList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
