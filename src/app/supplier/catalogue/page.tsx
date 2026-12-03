import { loadProtectedPage } from "@/lib/auth/page";
import type { Metadata } from "next";
import Link from "next/link";

import { CatalogueCard } from "@/components/supplier/catalogue-card";
import { CatalogueSearch } from "@/components/supplier/catalogue-search";
import { listSupplierCatalogue } from "@/lib/supplier/catalogue";

export const metadata: Metadata = { title: "Catalogue" };
export const instant = false;

export default async function CataloguePage({ searchParams }: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const params = await searchParams;
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const number = Number(params.page);
  const page = Number.isInteger(number) ? Math.min(1000, Math.max(1, number)) : 1;
  const { products, hasMore } = await loadProtectedPage(() => listSupplierCatalogue(search, page));
  const pageHref = (value: number) => `/supplier/catalogue?${new URLSearchParams({ q: search, page: String(value) })}`;
  return (
    <div className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold sm:text-3xl">Catalogue</h1>
        <div className="flex flex-wrap gap-3">
          <Link href="/supplier/offers/new" className="inline-flex min-h-11 items-center underline">
            Send offer
          </Link>
          <Link href="/supplier/catalogue/brands" className="inline-flex min-h-11 items-center underline">
            Manage catalogue brands
          </Link>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        Photos and your prices only — company prices stay hidden. Open an item to set your price.
      </p>
      <CatalogueSearch search={search} page={page} />
      {!products.length ? (
        <div className="space-y-2" role="status">
          <p>
            {search
              ? "No products match your search."
              : "No catalogue brands are assigned yet. Ask Admin to open your supplier → Assign brands and review supplier prices (catalogue access). “All brands” for requests is separate and does not fill this list. You can also request brands from Manage catalogue brands."}
          </p>
        </div>
      ) : null}
      {products.length ? (
        <div className="grid min-w-0 gap-3 md:grid-cols-2">
          {products.map((product) => <CatalogueCard key={product.productId} product={product} />)}
        </div>
      ) : null}
      {page > 1 || hasMore ? (
        <nav aria-label="Catalogue pages" className="flex gap-4">
          {page > 1 ? <Link className="inline-flex min-h-11 items-center underline" href={pageHref(page - 1)} prefetch={false}>Previous</Link> : null}
          {hasMore && page < 1000 ? <Link className="inline-flex min-h-11 items-center underline" href={pageHref(page + 1)} prefetch={false}>Next</Link> : null}
        </nav>
      ) : null}
    </div>
  );
}
