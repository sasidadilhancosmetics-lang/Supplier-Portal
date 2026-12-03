import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { updateProductAction } from "@/app/staff/products/actions";
import { CataloguePhotoControl } from "@/components/admin/catalogue-exclusion-controls";
import { ProductForm } from "@/components/staff/product-form";
import { ProductPhoto } from "@/components/staff/product-photo";
import { ProductMasterBadge } from "@/components/staff/product-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { requireStaffAreaPage } from "@/lib/auth/guards";
import { listBrandsForCompany } from "@/lib/brands/queries";
import { isProductDomainError } from "@/lib/products/errors";
import { getProduct } from "@/lib/products/queries";
import { cn } from "@/lib/utils";

export const instant = false;

type PageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  try {
    const { id } = await params;
    const product = await getProduct(id);
    return { title: product.name };
  } catch {
    return { title: "Product" };
  }
}

export default async function ProductDetailPage({ params }: PageProps) {
  const user = await requireStaffAreaPage();
  if (user.role !== "ADMIN") {
    redirect("/staff/osf");
  }

  const { id } = await params;
  let product;
  let brands;
  try {
    [product, brands] = await Promise.all([
      getProduct(id),
      listBrandsForCompany(),
    ]);
  } catch (error) {
    if (isProductDomainError(error) && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex max-w-2xl flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">
              {product.name}
            </h1>
            <ProductMasterBadge status={product.masterStatus} />
          </div>
          <p className="text-base leading-7 text-muted-foreground">
            Edit permitted fields. Master status and ERP identifiers are
            preserved and cannot be invented from this form.
          </p>
        </div>
        <Link
          href="/staff/products"
          className={cn(
            buttonVariants({ variant: "outline", className: "min-h-11" }),
          )}
        >
          Back
        </Link>
      </div>

      <section aria-labelledby="product-photo-heading" className="flex flex-col items-start gap-4 rounded-lg border p-4 sm:flex-row">
        <ProductPhoto url={product.photo?.url} alt={product.photo?.alt || product.name} large />
        <div className="space-y-2">
          <h2 id="product-photo-heading" className="font-medium">Product photo</h2>
          <p className="text-sm text-muted-foreground">
            Photos come from the Shopify product mapping stored in Cosmo.
          </p>
          {product.canRefreshPhoto ? (
            <>
              <p className="text-sm text-muted-foreground">
                Refresh is available for company catalogue products and products in the latest confirmed OSF import.
              </p>
              <CataloguePhotoControl productId={product.id} needsReview={product.photoNeedsReview} />
            </>
          ) : null}
        </div>
      </section>

      <ProductForm
        action={updateProductAction}
        brands={brands}
        productId={product.id}
        submitLabel="Save changes"
        defaults={{
          name: product.name,
          brandId: product.brandId,
          sku: product.sku,
          unitOfMeasure: product.unitOfMeasure,
          priorityStatus: product.priorityStatus,
          isActive: product.isActive,
        }}
        readOnlyMaster={{
          masterStatus: product.masterStatus,
          erpItemId: product.erpItemId,
          cosmoItemId: product.cosmoItemId,
        }}
      />
    </div>
  );
}
