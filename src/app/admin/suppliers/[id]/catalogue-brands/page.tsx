import Form from "next/form";
import Link from "next/link";

import { SupplierCataloguePrices } from "@/components/admin/supplier-catalogue-prices";
import { listCatalogueBrandsForAdmin } from "@/lib/supplier/catalogue-brands";
import { getSupplierForAdmin } from "@/lib/suppliers/queries";

import { reviewCatalogueBrandAction } from "./actions";

export const instant = false;

const statusLabels = { APPROVED: "Approved", PENDING: "Requested", REJECTED: "No access" };

export default async function AdminCatalogueBrandsPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; brandId?: string }>;
}) {
  const [{ id }, { error, brandId: rawBrandId }] = await Promise.all([params, searchParams]);
  const brandId = typeof rawBrandId === "string" ? rawBrandId.trim().slice(0, 128) : "";
  const [supplier, brands] = await Promise.all([getSupplierForAdmin(id), listCatalogueBrandsForAdmin(id)]);
  const review = reviewCatalogueBrandAction.bind(null, id);
  const approvedBrands = brands.filter((brand) => brand.catalogueAccess[0]?.status === "APPROVED");

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <Link href={`/admin/suppliers/${encodeURIComponent(id)}`} className="inline-flex min-h-11 items-center underline">
          Back to supplier
        </Link>
        <h1 className="text-2xl font-semibold">{supplier.name} · Catalogue brands</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Assign brands so this supplier can see items with photos and enter their own prices.
          Company prices stay Admin-only.
        </p>
        {error === "1" ? <p role="alert">This brand could not be updated.</p> : null}
        {!brands.length ? (
          <div role="status" className="space-y-2 rounded-xl border border-dashed px-4 py-6 text-sm">
            <p className="font-medium">No catalogue brands are available yet</p>
            <p className="text-muted-foreground">
              This list only shows brands that already have items in the standing
              Cosmo company catalogue. OSF board brands alone are not enough.
              Import or sync the Cosmo catalogue first (Admin → Integrations),
              then return here to Assign brands.
            </p>
            <Link
              href="/admin/settings/integrations"
              className="inline-flex min-h-11 items-center underline"
            >
              Open Integrations
            </Link>
          </div>
        ) : null}
        <ul className="divide-y rounded-lg border px-4">
          {brands.map((brand) => {
            const status = brand.catalogueAccess[0]?.status;
            return (
              <li key={brand.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium">{brand.name}</p>
                  {status ? <p className="text-sm text-muted-foreground">{statusLabels[status]}</p> : null}
                </div>
                <form action={review} className="flex flex-wrap gap-2">
                  <input type="hidden" name="brandId" value={brand.id} />
                  {status !== "APPROVED" ? (
                    <button name="decision" value="APPROVED" className="min-h-11 rounded-md border px-3 text-sm">
                      {status === "PENDING" ? "Approve" : "Assign"}
                    </button>
                  ) : null}
                  {status === "APPROVED" || status === "PENDING" ? (
                    <button name="decision" value="REJECTED" className="min-h-11 rounded-md border px-3 text-sm">
                      {status === "APPROVED" ? "Remove access" : "Reject"}
                    </button>
                  ) : null}
                </form>
              </li>
            );
          })}
        </ul>
      </div>

      <section className="space-y-4" aria-labelledby="supplier-prices-heading">
        <div className="space-y-2">
          <h2 id="supplier-prices-heading" className="text-xl font-semibold">
            Supplier item prices
          </h2>
          <p className="text-sm text-muted-foreground">
            Prices this supplier entered for items under their assigned brands.
          </p>
        </div>
        {approvedBrands.length > 1 ? (
          <Form action={`/admin/suppliers/${encodeURIComponent(id)}/catalogue-brands`} className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm">
              Brand
              <select
                name="brandId"
                defaultValue={brandId}
                className="min-h-11 rounded-md border bg-background px-3"
              >
                <option value="">All assigned brands</option>
                {approvedBrands.map((brand) => (
                  <option key={brand.id} value={brand.id}>{brand.name}</option>
                ))}
              </select>
            </label>
            <button className="min-h-11 rounded-md border px-3 text-sm">Filter</button>
          </Form>
        ) : null}
        <SupplierCataloguePrices supplierId={id} brandId={brandId || undefined} />
      </section>
    </div>
  );
}
