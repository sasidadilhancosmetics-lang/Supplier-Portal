import Link from "next/link";

import { listCatalogueBrandsForAdmin } from "@/lib/supplier/catalogue-brands";
import { getSupplierForAdmin } from "@/lib/suppliers/queries";

import { reviewCatalogueBrandAction } from "./actions";

export const instant = false;

const statusLabels = { APPROVED: "Approved", PENDING: "Requested", REJECTED: "No access" };

export default async function AdminCatalogueBrandsPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const [supplier, brands] = await Promise.all([getSupplierForAdmin(id), listCatalogueBrandsForAdmin(id)]);
  const review = reviewCatalogueBrandAction.bind(null, id);
  return (
    <div className="space-y-4">
      <Link href={`/admin/suppliers/${encodeURIComponent(id)}`} className="inline-flex min-h-11 items-center underline">Back to supplier</Link>
      <h1 className="text-2xl font-semibold">{supplier.name} · Catalogue brands</h1>
      {error === "1" ? <p role="alert">This brand could not be updated.</p> : null}
      {!brands.length ? <p role="status">No catalogue brands are available yet.</p> : null}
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
  );
}
