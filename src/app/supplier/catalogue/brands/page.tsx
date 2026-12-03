import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { loadProtectedPage } from "@/lib/auth/page";
import { listOwnCatalogueBrands } from "@/lib/supplier/catalogue-brands";
import { cn } from "@/lib/utils";

import { requestCatalogueBrandAction } from "./actions";

export const instant = false;

const statusLabels = {
  APPROVED: "Approved",
  PENDING: "Pending approval",
  REJECTED: "No access",
};

export default async function SupplierCatalogueBrandsPage({ searchParams }: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ error }, brands] = await Promise.all([
    searchParams,
    loadProtectedPage(listOwnCatalogueBrands),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Request brands
          </h1>
          <p className="text-sm text-muted-foreground">
            Ask for a brand if Admin has not opened it for you yet. Admin can
            also turn on All brands on your supplier profile.
          </p>
        </div>
        <Link
          href="/supplier/catalogue"
          className={cn(
            buttonVariants({
              variant: "outline",
              className: "min-h-11 w-full justify-center sm:w-auto",
            }),
          )}
        >
          Back to catalogue
        </Link>
      </div>

      {error === "1" ? (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          This brand could not be requested.
        </p>
      ) : null}

      {!brands.length ? (
        <div
          role="status"
          className="rounded-xl border border-dashed bg-card px-6 py-12 text-center"
        >
          <p className="text-base font-medium">No brands to request yet</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            When the company has products, brands appear here. Admin can also
            open brands on your supplier profile.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {brands.map((brand) => {
            const status = brand.catalogueAccess[0]?.status;
            return (
              <li
                key={brand.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">{brand.name}</p>
                  {status ? (
                    <p className="text-sm text-muted-foreground">
                      {statusLabels[status]}
                    </p>
                  ) : null}
                </div>
                {!status ? (
                  <form action={requestCatalogueBrandAction}>
                    <input type="hidden" name="brandId" value={brand.id} />
                    <button
                      type="submit"
                      className={cn(
                        buttonVariants({
                          className: "min-h-11 justify-center",
                        }),
                      )}
                    >
                      Request access
                    </button>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
