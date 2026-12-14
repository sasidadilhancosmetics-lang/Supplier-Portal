import { notFound } from "next/navigation"

import { BrandItemsForm, BrandList } from "@/components/admin/supplier-brand-picker"
import { listBrandItemAccess } from "@/lib/supplier/catalogue-admin"

export async function SupplierBrandItems({ supplierId, brandId, basePath }: {
  supplierId: string
  brandId: string
  basePath: string
}) {
  const data = await listBrandItemAccess(supplierId, brandId)
  if (!data) notFound()
  return (
    <section id="items" className="space-y-3 rounded-lg border p-4">
      <h2 className="text-lg font-medium">Brands &amp; items · {data.supplierName}</h2>
      <p className="text-sm text-muted-foreground">
        {data.supportsAllBrands
          ? "All brands is on, so this supplier sees every item you have not unticked. To give only chosen brands, an admin turns All brands off in Company profile."
          : "Choose a brand, tick the items this supplier supplies, then save. The supplier sees only those in their catalogue."}
      </p>
      {data.open ? (
        <div className="space-y-2 rounded-lg border bg-card p-3">
          <h3 className="font-medium">{data.open.name}</h3>
          <BrandItemsForm key={data.open.id} supplierId={supplierId} brandId={data.open.id} items={data.items} />
        </div>
      ) : null}
      {data.brands.length ? (
        <BrandList basePath={basePath} openId={data.open?.id ?? ""} brands={data.brands} />
      ) : (
        <p className="text-sm text-muted-foreground">No brands yet.</p>
      )}
    </section>
  )
}
