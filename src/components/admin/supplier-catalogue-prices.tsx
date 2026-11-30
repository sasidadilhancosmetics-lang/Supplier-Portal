import { ProductPhoto } from "@/components/staff/product-photo";
import { formatCataloguePrice } from "@/lib/supplier/catalogue-price-format";
import { listSupplierCataloguePricesForAdmin } from "@/lib/supplier/company-catalogue";

export async function SupplierCataloguePrices({
  supplierId,
  brandId,
}: {
  supplierId: string;
  brandId?: string;
}) {
  const { brands, items } = await listSupplierCataloguePricesForAdmin(supplierId, brandId ?? "");
  if (!brands.length) {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Assign a brand above to review this supplier’s item prices.
      </p>
    );
  }

  if (!items.length) {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        No catalogue items are visible for this supplier’s approved brands.
      </p>
    );
  }

  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {items.map((item) => (
        <li key={item.id} className="flex min-w-0 items-start gap-3 rounded-lg border p-4">
          <ProductPhoto url={item.photo ?? undefined} />
          <div className="min-w-0 space-y-1 break-words">
            <h3 className="font-medium">{item.name}</h3>
            <p className="text-sm text-muted-foreground">
              {item.brand.name} · {item.sku}
            </p>
            <p className="text-sm font-medium tabular-nums">
              {formatCataloguePrice({
                unitPrice: item.unitPrice,
                moq: item.moq,
                unitOfMeasure: item.unitOfMeasure,
              })}
            </p>
            {item.revision != null ? (
              <p className="text-xs text-muted-foreground">Revision {item.revision}</p>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
