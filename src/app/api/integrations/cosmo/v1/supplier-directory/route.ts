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
    const message = error instanceof Error ? error.message : "unknown";
    const prismaCode =
      typeof error === "object" &&
      error &&
      "code" in error &&
      typeof (error as { code?: unknown }).code === "string"
        ? (error as { code: string }).code
        : undefined;
    console.error("cosmo_supplier_directory_ingest_failed", {
      event: "cosmo_supplier_directory_ingest_failed",
      type: error instanceof Error ? error.name : "unknown",
      message: message.slice(0, 500),
      prismaCode,
    });
    return Response.json(
      cosmoErrorResponse(
        new CosmoIngestError(
          "TEMPORARY_UNAVAILABLE",
          prismaCode
            ? `Supplier directory could not be updated (${prismaCode}). Retry the push.`
            : `Supplier directory could not be updated. Retry the push. (${message.slice(0, 160)})`,
          { retryable: true, details: prismaCode ? { code: prismaCode } : undefined },
        ),
      ),
      { status: 503 },
    );
  }
}
