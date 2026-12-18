import { NextResponse } from "next/server";

import { isAuthorizationError } from "@/lib/auth/errors";
import { importOsfXlsxToBoard } from "@/lib/osf-board/import-osf-xlsx";

export const instant = false;
export const maxDuration = 60;

/**
 * Node route for Cosmo OSF .xlsx → board.
 * Kept off the /staff/osf RSC tree so the xlsx parser cannot crash the board page.
 */
export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Choose an OSF .xlsx file." }, { status: 400 });
    }
    const result = await importOsfXlsxToBoard(file);
    if (result.status !== "OK") {
      return NextResponse.json(
        {
          error: result.error,
          skippedNonPositiveQty:
            "skippedNonPositiveQty" in result ? result.skippedNonPositiveQty : undefined,
        },
        { status: result.status === "EMPTY" ? 400 : 400 },
      );
    }
    return NextResponse.json({
      ok: true,
      updated: result.updated,
      skippedNonPositiveQty: result.skippedNonPositiveQty,
      asOfDate: result.asOfDate,
    });
  } catch (error) {
    if (isAuthorizationError(error)) {
      const status = error.code === "UNAUTHENTICATED" ? 401 : 403;
      return NextResponse.json({ error: error.message }, { status });
    }
    console.error("osf_xlsx_upload_route_failed", {
      event: "osf_xlsx_upload_route_failed",
      type: error instanceof Error ? error.name : "unknown",
    });
    return NextResponse.json({ error: "Unable to import OSF file." }, { status: 500 });
  }
}
