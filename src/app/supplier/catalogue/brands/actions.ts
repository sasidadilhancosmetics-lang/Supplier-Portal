"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requestCatalogueBrand } from "@/lib/supplier/catalogue-brands";

export async function requestCatalogueBrandAction(data: FormData) {
  const requested = await requestCatalogueBrand(data.get("brandId"));
  revalidatePath("/supplier/catalogue/brands");
  redirect(requested ? "/supplier/catalogue/brands" : "/supplier/catalogue/brands?error=1");
}
