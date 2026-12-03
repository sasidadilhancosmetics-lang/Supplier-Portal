import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";

import { CompanyCatalogue } from "@/components/admin/company-catalogue";
import { requireStaffAreaPage } from "@/lib/auth/guards";

export const metadata: Metadata = {
  title: "Products",
  description: "Cosmo company catalogue for Admin.",
};

export const instant = false;

type ProductSearchParams = {
  q?: string;
  brandId?: string;
  masterStatus?: string;
  page?: string;
};

async function ProductsContent({ searchParams }: { searchParams: Promise<ProductSearchParams> }) {
  const [user, params] = await Promise.all([requireStaffAreaPage(), searchParams]);
  if (user.role !== "ADMIN") {
    redirect("/staff/osf");
  }

  return (
    <>
      <div className="flex max-w-2xl flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Products</h1>
        <p className="text-sm text-muted-foreground">
          Cosmo catalogue by brand. Open a brand for items, photos and company prices.
          Stock is Admin-only when Cosmo supplies it. Staff ordering uses the OSF board.
        </p>
      </div>
      <CompanyCatalogue q={params.q} brandId={params.brandId} page={params.page} />
    </>
  );
}

export default function ProductsPage({ searchParams }: { searchParams: Promise<ProductSearchParams> }) {
  return (
    <div className="flex flex-col gap-8">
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
