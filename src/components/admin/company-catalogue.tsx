import Link from "next/link";

import { ProductPhoto } from "@/components/staff/product-photo";
import { formatCataloguePrice } from "@/lib/supplier/catalogue-price-format";
import {
  listCompanyCatalogue,
  listCompanyCatalogueBrands,
} from "@/lib/supplier/company-catalogue";

const priceLabels = [
  ["standard", "Standard Selling"], ["ogf", "OGF"], ["gcc", "GCC"],
  ["discount", "Discount"], ["compareAt", "Compare-at"],
] as const;

function formatStock(onHand: string | null) {
  if (onHand === null) return null;
  const [whole, fraction = ""] = onHand.split(".");
  const trimmed = fraction.replace(/0+$/, "");
  return trimmed ? `${whole}.${trimmed}` : whole;
}

export async function CompanyCatalogue({
  q,
  brandId: rawBrandId,
  page: rawPage,
}: {
  q?: string;
  brandId?: string;
  page?: string;
}) {
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const brandId = typeof rawBrandId === "string" ? rawBrandId.trim().slice(0, 128) : "";
  const requestedPage = Number(rawPage);
  const page = Number.isSafeInteger(requestedPage) ? Math.min(1000, Math.max(1, requestedPage)) : 1;

  const showBrandIndex = !brandId && !search;
  if (showBrandIndex) {
    const brands = await listCompanyCatalogueBrands();
    return (
      <div className="space-y-5">
        <form method="get" action="/staff/products" className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">
            Search brands, items or SKUs
            <input
              name="q"
              defaultValue=""
              maxLength={100}
              placeholder="Search across all brands"
              className="min-h-11 rounded-md border bg-background px-3"
            />
          </label>
          <button className="min-h-11 rounded-md border px-3 text-sm">Search</button>
        </form>
        {!brands.length ? (
          <p role="status">No brands have been imported from Cosmo yet.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {brands.map((brand) => (
              <li key={brand.id}>
                <Link
                  href={`/staff/products?brandId=${encodeURIComponent(brand.id)}`}
                  className="flex min-h-11 min-w-0 items-center gap-3 rounded-lg border p-4 underline-offset-4 hover:underline"
                >
                  <ProductPhoto url={brand.photo ?? undefined} />
                  <div className="min-w-0">
                    <h2 className="font-semibold [overflow-wrap:anywhere]">{brand.name}</h2>
                    <p className="text-sm text-muted-foreground">
                      {brand.itemCount} {brand.itemCount === 1 ? "item" : "items"}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  const { items, hasMore, brands } = await listCompanyCatalogue(search, page, brandId);
  const selectedBrand = brands.find((brand) => brand.id === brandId);
  const pageHref = (value: number) =>
    `/staff/products?${new URLSearchParams({ q: search, brandId, page: String(value) })}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Link href="/staff/products" className="inline-flex min-h-11 items-center underline">
          All brands
        </Link>
        {selectedBrand ? (
          <p className="text-muted-foreground" aria-current="page">
            {selectedBrand.name}
          </p>
        ) : search ? (
          <p className="text-muted-foreground" aria-current="page">
            Search results
          </p>
        ) : null}
      </div>

      <form
        key={JSON.stringify([search, brandId])}
        method="get"
        action="/staff/products"
        className="flex flex-wrap items-end gap-3"
      >
        <label className="grid gap-1 text-sm">
          Search brand, item or SKU
          <input
            name="q"
            defaultValue={search}
            maxLength={100}
            className="min-h-11 rounded-md border bg-background px-3"
          />
        </label>
        <label className="grid min-w-0 gap-1 text-sm">
          Brand
          <select
            name="brandId"
            defaultValue={brandId}
            disabled={!brands.length}
            className="min-h-11 max-w-full rounded-md border bg-background px-3"
          >
            <option value="">All brands</option>
            {brands.map((brand) => (
              <option key={brand.id} value={brand.id}>{brand.name}</option>
            ))}
          </select>
        </label>
        <button className="min-h-11 rounded-md border px-3 text-sm">Apply</button>
      </form>

      {!items.length ? (
        <div className="flex flex-wrap items-center gap-3" role="status">
          <p>
            {brands.length
              ? "No items match these filters."
              : "No items have been imported from Cosmo."}
          </p>
          {brands.length && (search || brandId) ? (
            <Link className="inline-flex min-h-11 items-center underline" href="/staff/products">
              Back to brands
            </Link>
          ) : null}
        </div>
      ) : null}

      <ul className="grid gap-3 md:grid-cols-2">
        {items.map((product) => {
          const prices = priceLabels.filter(([key]) => product.prices[key] != null);
          const stock = formatStock(product.stockOnHand);
          return (
            <li key={product.id} className="flex min-w-0 items-start gap-3 rounded-lg border p-4">
              <ProductPhoto url={product.photo ?? undefined} />
              <div className="min-w-0 space-y-2 break-words">
                <h2 className="font-semibold">
                  <Link
                    href={`/staff/products/${encodeURIComponent(product.id)}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {product.name}
                  </Link>
                </h2>
                <p className="text-sm text-muted-foreground">
                  {product.brand.name} · {product.sku}
                </p>
                {stock !== null ? (
                  <p className="text-sm tabular-nums">
                    Stock <span className="text-muted-foreground">{stock}</span>
                  </p>
                ) : null}
                {prices.length ? (
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                    {prices.map(([key, label]) => (
                      <div key={key} className="contents">
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd className="tabular-nums">
                          {formatCataloguePrice({ unitPrice: product.prices[key]!, moq: null })}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="text-sm text-muted-foreground">No company prices supplied.</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {page > 1 || hasMore ? (
        <nav aria-label="Catalogue item pages" className="flex gap-4">
          {page > 1 ? (
            <Link className="min-h-11 underline" href={pageHref(page - 1)}>Previous</Link>
          ) : null}
          {hasMore && page < 1000 ? (
            <Link className="min-h-11 underline" href={pageHref(page + 1)}>Next</Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
