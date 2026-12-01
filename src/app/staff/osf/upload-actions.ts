"use server";

import { revalidatePath } from "next/cache";

export type OsfXlsxImportState = {
  ok?: boolean;
  error?: string;
  updated?: number;
  skippedNonPositiveQty?: number;
  asOfDate?: string | null;
};

/**
 * Isolated from other OSF board actions so exceljs is not loaded on every /staff/osf render.
 */
export async function importOsfXlsxAction(
  _prev: OsfXlsxImportState,
  formData: FormData,
): Promise<OsfXlsxImportState> {
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { error: "Choose an OSF .xlsx file." };
  }
  try {
    const { importOsfXlsxToBoard } = await import("@/lib/osf-board/import-osf-xlsx");
    const result = await importOsfXlsxToBoard(file);
    if (result.status !== "OK") {
      return {
        error: result.error,
        skippedNonPositiveQty: "skippedNonPositiveQty" in result
          ? result.skippedNonPositiveQty
          : undefined,
      };
    }
    revalidatePath("/staff/osf");
    revalidatePath("/staff/products");
    return {
      ok: true,
      updated: result.updated,
      skippedNonPositiveQty: result.skippedNonPositiveQty,
      asOfDate: result.asOfDate,
    };
  } catch (error) {
    console.error("osf_xlsx_import_failed", {
      event: "osf_xlsx_import_failed",
      type: error instanceof Error ? error.name : "unknown",
    });
    return {
      error: error instanceof Error ? error.message : "Unable to import OSF file.",
    };
  }
}
