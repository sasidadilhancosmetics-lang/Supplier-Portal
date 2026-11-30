import "server-only";

import { requireAdmin } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { companyPricesSchema } from "@/lib/integrations/cosmo/catalogue-schema";
import { catalogueImageUrl } from "@/lib/supplier/catalogue-image";

export async function listCompanyCatalogue(search: string, page: number) {
  const { companyId } = await requireAdmin();
  const pageSize = 25;
  const rows = await prisma.product.findMany({
    where: {
      companyId,
      companyCatalogueItem: { isNot: null },
      ...(search ? { OR: [
        { name: { contains: search, mode: "insensitive" } },
        { sku: { contains: search, mode: "insensitive" } },
        { brand: { name: { contains: search, mode: "insensitive" } } },
      ] } : {}),
    },
    orderBy: [{ brand: { name: "asc" } }, { name: "asc" }, { id: "asc" }],
    skip: (page - 1) * pageSize,
    take: pageSize + 1,
    select: {
      id: true, name: true, sku: true,
      brand: { select: { name: true } },
      companyCatalogueItem: { select: { companyPrices: true } },
      catalogueMedia: { select: { imageUrl: true, status: true, mappedSku: true } },
    },
  });
  return {
    hasMore: rows.length > pageSize,
    items: rows.slice(0, pageSize).map(({ companyCatalogueItem, catalogueMedia, ...product }) => ({
      ...product,
      prices: companyPricesSchema.safeParse(companyCatalogueItem?.companyPrices).data ?? {},
      photo: catalogueMedia?.status === "APPROVED" && catalogueMedia.mappedSku === product.sku
        ? catalogueImageUrl(catalogueMedia.imageUrl) : null,
    })),
  };
}
