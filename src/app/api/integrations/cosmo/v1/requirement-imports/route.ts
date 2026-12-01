import { after, NextResponse } from "next/server";

import { CosmoIngestError, cosmoErrorResponse } from "@/lib/integrations/cosmo/errors";
import {
  ingestCosmoOsfRequirementImport,
  refreshOsfBoardBestEffort,
} from "@/lib/integrations/cosmo/ingest";

/** Full OSF pushes (~600+ lines) need headroom beyond the default serverless limit. */
export const maxDuration = 300;

const allowedErrorTypes = new Set([
  "Error", "TypeError", "RangeError", "ReferenceError",
  "PrismaClientKnownRequestError", "PrismaClientUnknownRequestError",
  "PrismaClientValidationError", "PrismaClientInitializationError", "PrismaClientRustPanicError",
]);

/**
 * Cosmo OS → Portal OSF ingest (cosmo-osf-push.v1).
 * Auth: IntegrationCredential Bearer. companyId from credential only.
 * Runs on the default Node.js runtime (`cacheComponents` disallows `runtime` segment config).
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => {
      throw new CosmoIngestError("VALIDATION", "Request body must be JSON.");
    });

    const result = await ingestCosmoOsfRequirementImport({
      authorizationHeader: request.headers.get("authorization"),
      contractVersionHeader: request.headers.get("x-contract-version"),
      idempotencyKeyHeader: request.headers.get("idempotency-key"),
      body,
    });

    if (result.boardRefresh) {
      const job = result.boardRefresh;
      // Must await inside after() or Vercel ends the isolate before board upserts finish
      // (Send 201 with 641 lines while OsfWorkingItem stayed at 81).
      after(async () => {
        await refreshOsfBoardBestEffort(job);
      });
    }

    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    if (error instanceof CosmoIngestError) {
      return NextResponse.json(cosmoErrorResponse(error), {
        status: error.httpStatus,
      });
    }
    // Messages/stacks can contain credentials, query arguments or inbound data.
    const errorType = error instanceof Error && allowedErrorTypes.has(error.name) ? error.name : "UnknownError";
    const code = error != null && typeof error === "object" && "code" in error &&
      typeof error.code === "string" && /^P\d{4}$/.test(error.code) ? error.code : "UNCLASSIFIED";
    const message =
      error instanceof Error ? error.message.slice(0, 240) : "Unexpected ingest failure.";
    console.error("cosmo osf ingest failed", { errorType, code, message });
    return NextResponse.json(
      cosmoErrorResponse(
        new CosmoIngestError(
          "TEMPORARY_UNAVAILABLE",
          code !== "UNCLASSIFIED"
            ? `OSF ingest failed (${code}). Retry the send.`
            : "Unexpected ingest failure. Retry the send.",
          { retryable: true, details: { code, errorType } },
        ),
      ),
      { status: 503 },
    );
  }
}
