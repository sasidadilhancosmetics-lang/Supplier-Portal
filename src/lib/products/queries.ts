import "server-only";

import type {
  ProductMasterStatus,
  ProductPriorityStatus,
  ProductCatalogueMedia,
} from "@/generated/prisma/client";
import { Prisma } from "@/generated/prisma/client";

import { requireStaffPermission } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { catalogueImageUrl } from "@/lib/supplier/catalogue-image";

import { PRODUCT_PAGE_SIZE } from "./constants";
import { ProductDomainError } from "./errors";
import { productListQuerySchema } from "./schema";

const cataloguePhoto = {
  select: { status: true, mappedSku: true, imageUrl: true, imageAlt: true },
} as const;

type CataloguePhotoFields = Pick<ProductCatalogueMedia, keyof typeof cataloguePhoto.select>;
type ProductPhoto = { url: string; alt: string | null };

function approvedPhoto(sku: string | null, media: CataloguePhotoFields | null): ProductPhoto | null {
  if (!sku || media?.status !== "APPROVED" || media.mappedSku !== sku) return null;
  const url = catalogueImageUrl(media.imageUrl);
  return url ? { url, alt: media.imageAlt } : null;
}

export type ProductListItem = {
  id: string;
  name: string;
  sku: string | null;
  erpItemId: string | null;
  cosmoItemId: string | null;
  unitOfMeasure: string | null;
  priorityStatus: ProductPriorityStatus;
  masterStatus: ProductMasterStatus;
  isActive: boolean;
  brand: { id: string; name: string };
  createdAt: Date;
  photo: ProductPhoto | null;
};

export async function listProducts(rawQuery: {
  q?: string;
  brandId?: string;
  masterStatus?: string;
  page?: string | number;
}) {
  const user = await requireStaffPermission("MANAGE_PRODUCTS");
  const parsed = productListQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ProductDomainError("VALIDATION", "Invalid list filters.");
  }

  const { q, brandId, masterStatus, page } = parsed.data;
  const purchasingScope: Prisma.ProductWhereInput = user.role === "ADMIN"
    ? { AND: [{ OR: [
      { companyCatalogueItem: { is: null } },
      { osfImportLines: { some: { companyId: user.companyId } } },
    ] }] }
    : { companyCatalogueItem: { is: null } };
  const where: Prisma.ProductWhereInput = {
    companyId: user.companyId,
    ...purchasingScope,
  };

  if (brandId) where.brandId = brandId;
  if (masterStatus) where.masterStatus = masterStatus;
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { sku: { contains: q, mode: "insensitive" } },
      { erpItemId: { contains: q, mode: "insensitive" } },
    ];
  }

  const [total, rows, brands] = await prisma.$transaction([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      orderBy: [{ name: "asc" }, { createdAt: "desc" }],
      skip: (page - 1) * PRODUCT_PAGE_SIZE,
      take: PRODUCT_PAGE_SIZE,
      include: {
        brand: { select: { id: true, name: true } },
        catalogueMedia: cataloguePhoto,
      },
    }),
    prisma.brand.findMany({
      where: { companyId: user.companyId, products: { some: {
        companyId: user.companyId,
        ...purchasingScope,
      } } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const items: ProductListItem[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    sku: row.sku,
    erpItemId: row.erpItemId,
    cosmoItemId: row.cosmoItemId,
    unitOfMeasure: row.unitOfMeasure,
    priorityStatus: row.priorityStatus,
    masterStatus: row.masterStatus,
    isActive: row.isActive,
    brand: row.brand,
    createdAt: row.createdAt,
    photo: approvedPhoto(row.sku, row.catalogueMedia),
  }));

  return {
    items,
    brands,
    total,
    page,
    pageSize: PRODUCT_PAGE_SIZE,
    pageCount: Math.max(1, Math.ceil(total / PRODUCT_PAGE_SIZE)),
    q,
    brandId: brandId ?? null,
    masterStatus: masterStatus ?? null,
  };
}

export async function getProduct(productId: string) {
  const user = await requireStaffPermission("MANAGE_PRODUCTS");
  const product = await prisma.product.findFirst({
    where: {
      id: productId, companyId: user.companyId,
      ...(user.role === "ADMIN" ? {} : { companyCatalogueItem: { is: null } }),
    },
    include: {
      brand: { select: { id: true, name: true } },
      catalogueMedia: cataloguePhoto,
    },
  });
  if (!product) {
    throw new ProductDomainError("NOT_FOUND", "Product not found.");
  }
  const { catalogueMedia, ...details } = product;
  return {
    ...details,
    photo: approvedPhoto(product.sku, catalogueMedia),
    photoNeedsReview: catalogueMedia?.status === "NEEDS_REVIEW" && catalogueMedia.mappedSku === product.sku,
    canRefreshPhoto: user.role === "ADMIN",
  };
}
