import Link from "next/link";

import { loadProtectedPage } from "@/lib/auth/page";
import { listOwnCatalogueBrands } from "@/lib/supplier/catalogue-brands";

import { requestCatalogueBrandAction } from "./actions";

export const instant = false;

const statusLabels = { APPROVED: "Approved", PENDING: "Pending approval", REJECTED: "No access" };

export default async function SupplierCatalogueBrandsPage({ searchParams }: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ error }, brands] = await Promise.all([searchParams, loadProtectedPage(listOwnCatalogueBrands)]);
  return (
    <div className="space-y-4">
      <Link href="/supplier/catalogue" className="inline-flex min-h-11 items-center underline">Back to catalogue</Link>
      <h1 className="text-2xl font-semibold">Catalogue brands</h1>
      <p className="text-sm text-muted-foreground">
        Request access to a brand. Admin assigns brands before items appear in your catalogue.
      </p>
      {error === "1" ? <p role="alert">This brand is unavailable.</p> : null}
      {!brands.length ? (
        <p role="status" className="text-sm text-muted-foreground">
          No catalogue brands are available yet. The company must import the
          Cosmo catalogue first, then Admin assigns brands on your supplier
          page. “All brands” for requests does not fill this list.
        </p>
      ) : null}
      <ul className="divide-y rounded-lg border px-4">
        {brands.map((brand) => {
          const status = brand.catalogueAccess[0]?.status;
          return (
            <li key={brand.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span className="font-medium">{brand.name}</span>
              {status ? <span className="text-sm text-muted-foreground">{statusLabels[status]}</span> : (
                <form action={requestCatalogueBrandAction}>
                  <input type="hidden" name="brandId" value={brand.id} />
                  <button className="min-h-11 rounded-md border px-3 text-sm">Request access</button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
