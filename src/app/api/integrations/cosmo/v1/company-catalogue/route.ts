import { ingestCompanyCatalogue } from "@/lib/integrations/cosmo/catalogue-ingest";
import { CosmoIngestError, cosmoErrorResponse } from "@/lib/integrations/cosmo/errors";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const result = await ingestCompanyCatalogue(
      request.headers.get("authorization"),
      request.headers.get("x-contract-version"),
      body,
    );
    return Response.json(result);
  } catch (error) {
    const safe = error instanceof CosmoIngestError ? error : new CosmoIngestError(
      "TEMPORARY_UNAVAILABLE", "The catalogue could not be updated.", { retryable: true },
    );
    return Response.json(cosmoErrorResponse(safe), { status: safe.httpStatus });
  }
}
