"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { reviewCatalogueBrand } from "@/lib/supplier/catalogue-brands";

export async function reviewCatalogueBrandAction(supplierId: string, data: FormData) {
  const path = `/admin/suppliers/${encodeURIComponent(supplierId)}/catalogue-brands`;
  const reviewed = await reviewCatalogueBrand({
    supplierId, brandId: data.get("brandId"), decision: data.get("decision"),
  });
  revalidatePath(path);
  revalidatePath("/supplier/catalogue", "layout");
  redirect(reviewed ? path : `${path}?error=1`);
}
