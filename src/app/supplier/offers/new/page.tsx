import type { Metadata } from "next";
import Link from "next/link";

import { ProductOfferForm } from "@/components/supplier/product-offer-form";
import { buttonVariants } from "@/components/ui/button";
import { loadProtectedPage } from "@/lib/auth/page";
import { listSupplierCatalogue } from "@/lib/supplier/catalogue";
import {
  listCompanyBrandsForOfferForm,
} from "@/lib/product-offers/queries";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "New offer" };
export const instant = false;

export default async function NewSupplierOfferPage() {
  const [{ products }, brands] = await loadProtectedPage(async () =>
    Promise.all([
      listSupplierCatalogue("", 1),
      listCompanyBrandsForOfferForm(),
    ]),
  );

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold sm:text-3xl">New offer</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Catalogue items show your prices only. New items need a photo.
          </p>
        </div>
        <Link
          href="/supplier/offers"
          className={cn(
            buttonVariants({ variant: "outline", className: "min-h-11" }),
          )}
        >
          Back
        </Link>
      </div>
      <ProductOfferForm catalogueProducts={products} brands={brands} />
    </div>
  );
}
