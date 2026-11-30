import Link from "next/link";

import { ProductPhoto } from "@/components/staff/product-photo";
import { formatCataloguePrice } from "@/lib/supplier/catalogue-price-format";
import { listCompanyCatalogue } from "@/lib/supplier/company-catalogue";

export const instant = false;

const priceLabels = [
  ["standard", "Standard Selling"], ["ogf", "OGF"], ["gcc", "GCC"],
  ["discount", "Discount"], ["compareAt", "Compare-at"],
] as const;

export default async function CompanyCataloguePage({ searchParams }: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const { q, page: rawPage } = await searchParams;
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const requestedPage = Number(rawPage);
  const page = Number.isSafeInteger(requestedPage) ? Math.min(1000, Math.max(1, requestedPage)) : 1;
  const { items, hasMore } = await listCompanyCatalogue(search, page);
  const pageHref = (value: number) => `/admin/catalogue?${new URLSearchParams({ q: search, page: String(value) })}`;
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-semibold">Company catalogue</h1>
      <form method="get" action="/admin/catalogue" className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          Search brand, item or SKU
          <input name="q" defaultValue={search} maxLength={100} className="min-h-11 rounded-md border bg-background px-3" />
        </label>
        <button className="min-h-11 rounded-md border px-3 text-sm">Search</button>
      </form>
      {!items.length ? <p role="status">{search ? "No products match your search." : "No company products have been imported from Cosmo."}</p> : null}
      <ul className="grid gap-3 md:grid-cols-2">
        {items.map((product) => {
          const prices = priceLabels.filter(([key]) => product.prices[key] != null);
          return (
            <li key={product.id} className="flex min-w-0 items-start gap-3 rounded-lg border p-4">
              <ProductPhoto url={product.photo ?? undefined} />
              <div className="min-w-0 space-y-2 break-words">
                <h2 className="font-semibold">{product.name}</h2>
                <p className="text-sm text-muted-foreground">{product.brand.name} · {product.sku}</p>
                {prices.length ? (
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                    {prices.map(([key, label]) => (
                      <div key={key} className="contents">
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd className="tabular-nums">{formatCataloguePrice({ unitPrice: product.prices[key]!, moq: null })}</dd>
                      </div>
                    ))}
                  </dl>
                ) : <p className="text-sm text-muted-foreground">No company prices supplied.</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {page > 1 || hasMore ? (
        <nav aria-label="Company catalogue pages" className="flex gap-4">
          {page > 1 ? <Link className="min-h-11 underline" href={pageHref(page - 1)}>Previous</Link> : null}
          {hasMore && page < 1000 ? <Link className="min-h-11 underline" href={pageHref(page + 1)}>Next</Link> : null}
        </nav>
      ) : null}
    </div>
  );
}
