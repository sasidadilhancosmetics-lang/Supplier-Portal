import { CosmoIngestError, cosmoErrorResponse } from "@/lib/integrations/cosmo/errors";
import { ingestCosmoSupplierDirectory } from "@/lib/integrations/cosmo/supplier-directory-ingest";

/** Cosmo OS → Portal supplier directory (cosmo-supplier-directory.v1). */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const result = await ingestCosmoSupplierDirectory(
      request.headers.get("authorization"),
      request.headers.get("x-contract-version"),
      body,
    );
    return Response.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof CosmoIngestError) {
      return Response.json(cosmoErrorResponse(error), { status: error.httpStatus });
    }
    console.error("cosmo_supplier_directory_ingest_failed", {
      event: "cosmo_supplier_directory_ingest_failed",
      type: error instanceof Error ? error.name : "unknown",
    });
    return Response.json(
      cosmoErrorResponse(
        new CosmoIngestError(
          "TEMPORARY_UNAVAILABLE",
          "Supplier directory could not be updated. Retry the push.",
          { retryable: true },
        ),
      ),
      { status: 503 },
    );
  }
}
