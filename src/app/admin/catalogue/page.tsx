import { redirect } from "next/navigation";

export const instant = false;

export default async function LegacyCompanyCataloguePage({ searchParams }: {
  searchParams: Promise<{ q?: string; brandId?: string; page?: string }>;
}) {
  const filters = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (["q", "brandId", "page"].includes(key) && typeof value === "string") filters.set(key, value);
  }
  redirect(filters.size ? `/staff/products?${filters}` : "/staff/products");
}
