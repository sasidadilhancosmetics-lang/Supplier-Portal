import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { CompanyCatalogue } from "@/components/admin/company-catalogue";
import { ProductPhoto } from "@/components/staff/product-photo";
import { ProductMasterBadge } from "@/components/staff/product-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { requireStaffAreaPage } from "@/lib/auth/guards";
import { rethrowPageAuthError } from "@/lib/auth/page";
import { isProductDomainError } from "@/lib/products/errors";
import { listProducts } from "@/lib/products/queries";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Products",
  description: "Product master for the purchasing company.",
};

export const instant = false;

type ProductSearchParams = {
  q?: string;
  brandId?: string;
  masterStatus?: string;
  page?: string;
  view?: string;
};

async function ProductList({
  params,
  showViewPicker,
}: {
  params: ProductSearchParams;
  showViewPicker: boolean;
}) {
  let result: Awaited<ReturnType<typeof listProducts>> | null = null;
  let errorMessage: string | null = null;

  try {
    result = await listProducts(params);
  } catch (error) {
    rethrowPageAuthError(error);
    errorMessage = isProductDomainError(error)
      ? error.message
      : "Unable to load products.";
  }

  if (errorMessage || !result) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
      >
        {errorMessage ?? "Unable to load products."}
      </div>
    );
  }

  const hasFilters = Boolean(result.q || result.brandId || result.masterStatus);
  const clearHref = showViewPicker ? "/staff/products?view=purchasing" : "/staff/products";
  const pageHref = (page: number) => `/staff/products?${new URLSearchParams({
    ...(showViewPicker ? { view: "purchasing" } : {}),
    ...(result.q ? { q: result.q } : {}),
    ...(result.brandId ? { brandId: result.brandId } : {}),
    ...(result.masterStatus ? { masterStatus: result.masterStatus } : {}),
    page: String(page),
  })}`;

  return (
    <div className="flex flex-col gap-6">
      <form
        key={JSON.stringify([result.q, result.brandId, result.masterStatus])}
        method="get"
        action="/staff/products"
        className="grid gap-3 rounded-lg border p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto_auto] lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_auto_auto]"
      >
        <input type="hidden" name="page" value="1" />
        {showViewPicker ? <input type="hidden" name="view" value="purchasing" /> : null}
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Search</span>
          <input
            name="q"
            defaultValue={result.q}
            placeholder="Name, SKU, or ERP id"
            className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Brand</span>
          <select
            name="brandId"
            defaultValue={result.brandId ?? ""}
            disabled={result.brands.length === 0}
            className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm disabled:opacity-60"
          >
            <option value="">{result.brands.length ? "All brands" : "No product brands yet"}</option>
            {result.brands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Master</span>
          <select
            name="masterStatus"
            defaultValue={result.masterStatus ?? ""}
            className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm"
          >
            <option value="">All</option>
            <option value="PROVISIONAL">Provisional</option>
            <option value="ERP_LINKED">ERP linked</option>
          </select>
        </label>
        <div className="flex items-end">
          <button
            type="submit"
            className={cn(buttonVariants({ className: "min-h-11 w-full" }))}
          >
            Apply
          </button>
        </div>
      </form>

      {result.items.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted px-4 py-6 text-sm">
          {result.brands.length ? (
            <>
              <div>
                <p>No products match these filters.</p>
                {result.masterStatus === "ERP_LINKED" ? (
                  <p className="text-muted-foreground">
                    Choose All under Master to include provisional products.
                  </p>
                ) : null}
              </div>
              {hasFilters ? (
                <Link
                  href={clearHref}
                  className={buttonVariants({ variant: "outline", className: "min-h-11" })}
                >
                  Clear filters
                </Link>
              ) : null}
            </>
          ) : (
            <p>No products yet. Brands and products appear after a Cosmo OSF import.</p>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b bg-muted/50">
              <tr>
                <th className="px-3 py-3 font-medium">Product</th>
                <th className="px-3 py-3 font-medium">Brand</th>
                <th className="px-3 py-3 font-medium">SKU</th>
                <th className="px-3 py-3 font-medium">ERP Item ID</th>
                <th className="px-3 py-3 font-medium">Priority</th>
                <th className="px-3 py-3 font-medium">Master</th>
              </tr>
            </thead>
            <tbody>
              {result.items.map((product) => (
                <tr key={product.id} className="border-b last:border-0">
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-3">
                      <ProductPhoto url={product.photo?.url} />
                      <div className="min-w-28 [overflow-wrap:anywhere]">
                        <Link
                          href={`/staff/products/${product.id}`}
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          {product.name}
                        </Link>
                        {!product.isActive ? (
                          <span className="ml-2 text-muted-foreground">
                            (inactive)
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-muted-foreground">
                    {product.brand.name}
                  </td>
                  <td className="px-3 py-3 text-muted-foreground">
                    {product.sku ?? "—"}
                  </td>
                  <td className="px-3 py-3 text-muted-foreground">
                    {product.erpItemId ?? "—"}
                  </td>
                  <td className="px-3 py-3 text-muted-foreground">
                    {product.priorityStatus}
                  </td>
                  <td className="px-3 py-3">
                    <ProductMasterBadge status={product.masterStatus} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <p>
          Page {result.page} of {result.pageCount} · {result.total} total
        </p>
        <div className="flex gap-2">
          {result.page > 1 ? (
            <Link
              href={pageHref(result.page - 1)}
              className={cn(
                buttonVariants({ variant: "outline", className: "min-h-11" }),
              )}
            >
              Previous
            </Link>
          ) : null}
          {result.page < result.pageCount ? (
            <Link
              href={pageHref(result.page + 1)}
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

async function ProductsContent({ searchParams }: { searchParams: Promise<ProductSearchParams> }) {
  const [user, params] = await Promise.all([requireStaffAreaPage(), searchParams]);
  const showViewPicker = user.role === "ADMIN";
  const showCompanyItems = showViewPicker && params.view !== "purchasing" && !params.masterStatus;

  return (
    <>
      {showViewPicker ? (
        <nav aria-label="Product views" className="flex flex-wrap gap-2">
          <Link
            href="/staff/products"
            aria-current={showCompanyItems ? "page" : undefined}
            className={buttonVariants({ variant: showCompanyItems ? "default" : "outline", className: "min-h-11" })}
          >
            Company items
          </Link>
          <Link
            href="/staff/products?view=purchasing"
            aria-current={showCompanyItems ? undefined : "page"}
            className={buttonVariants({ variant: showCompanyItems ? "outline" : "default", className: "min-h-11" })}
          >
            Purchasing products
          </Link>
        </nav>
      ) : null}
      {showCompanyItems ? <CompanyCatalogue q={params.q} brandId={params.brandId} page={params.page} /> : (
        <ProductList params={params} showViewPicker={showViewPicker} />
      )}
    </>
  );
}

export default function ProductsPage({ searchParams }: { searchParams: Promise<ProductSearchParams> }) {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex max-w-2xl flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">Products</h1>
        </div>
      </div>

      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">Loading products…</p>
        }
      >
        <ProductsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
