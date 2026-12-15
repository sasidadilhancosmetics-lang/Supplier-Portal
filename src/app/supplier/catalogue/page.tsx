import { loadProtectedPage } from "@/lib/auth/page";
import type { Metadata } from "next";
import Link from "next/link";

import { CatalogueCard } from "@/components/supplier/catalogue-card";
import { CatalogueSearch } from "@/components/supplier/catalogue-search";
import { buttonVariants } from "@/components/ui/button";
import { listSupplierCatalogue, listSupplierCatalogueBrands } from "@/lib/supplier/catalogue";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Catalogue" };
export const instant = false;

export default async function CataloguePage({ searchParams }: {
  searchParams: Promise<{ q?: string; page?: string; brand?: string }>;
}) {
  const params = await searchParams;
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const number = Number(params.page);
  const page = Number.isInteger(number) ? Math.min(1000, Math.max(1, number)) : 1;
  const brand = typeof params.brand === "string" ? params.brand.trim().slice(0, 200) : "";
  // No search and no brand picked: show brand cards instead of every item.
  const showBrands = !search && !brand;
  const brands = showBrands ? await loadProtectedPage(() => listSupplierCatalogueBrands()) : [];
  const { products, hasMore } = showBrands
    ? { products: [], hasMore: false }
    : await loadProtectedPage(() => listSupplierCatalogue(search, page, brand || undefined));
  const pageHref = (value: number) => `/supplier/catalogue?${new URLSearchParams({ q: search, page: String(value), ...(brand ? { brand } : {}) })}`;

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Catalogue
          </h1>
          <p className="max-w-xl text-sm text-muted-foreground">
            Your brand items and photos. Set your prices here — company prices
            stay hidden.
          </p>
        </div>
      </div>

      <CatalogueSearch search={search} page={page} />

      {brand && !search ? (
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/supplier/catalogue" className="min-h-11 content-center text-sm underline underline-offset-4">
            All brands
          </Link>
          <h2 className="text-lg font-semibold">{brand}</h2>
        </div>
      ) : null}

      {showBrands ? (
        brands.length ? (
          <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {brands.map((row) => (
              <Link
                key={row.brand}
                href={`/supplier/catalogue?${new URLSearchParams({ brand: row.brand })}`}
                prefetch={false}
                className="flex min-h-11 items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 hover:border-primary/50"
              >
                <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{row.brand}</span>
                <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                  {row.count} item{row.count === 1 ? "" : "s"}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <div role="status" className="rounded-xl border border-dashed bg-card px-6 py-12 text-center">
            <p className="text-base font-medium">No catalogue items yet</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              Your company chooses which brands and items you see. They appear here once assigned.
            </p>
          </div>
        )
      ) : null}

      {!showBrands && !products.length ? (
        <div
          role="status"
          className="rounded-xl border border-dashed bg-card px-6 py-12 text-center"
        >
          <p className="text-base font-medium">
            {search ? "No products match your search" : "No catalogue items yet"}
          </p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            {search
              ? "Try another SKU, barcode, product, or brand name."
              : "Your company chooses which brands and items you see. They appear here once assigned."}
          </p>
        </div>
      ) : null}

      {products.length ? (
        <div className="grid min-w-0 gap-3 md:grid-cols-2">
          {products.map((product) => (
            <CatalogueCard key={product.productId} product={product} />
          ))}
        </div>
      ) : null}

      {page > 1 || hasMore ? (
        <nav
          aria-label="Catalogue pages"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          {page > 1 ? (
            <Link
              href={pageHref(page - 1)}
              prefetch={false}
              className={cn(
                buttonVariants({
                  variant: "outline",
                  className: "min-h-11",
                }),
              )}
            >
              Previous
            </Link>
          ) : (
            <span />
          )}
          {hasMore && page < 1000 ? (
            <Link
              href={pageHref(page + 1)}
              prefetch={false}
              className={cn(
                buttonVariants({
                  variant: "outline",
                  className: "min-h-11",
                }),
              )}
            >
              Next
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
