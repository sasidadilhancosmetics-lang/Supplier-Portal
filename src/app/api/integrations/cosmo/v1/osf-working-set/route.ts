import { NextResponse } from "next/server";

import { CosmoIngestError } from "@/lib/integrations/cosmo/errors";
import { ingestOsfWorkingSet } from "@/lib/integrations/cosmo/osf-working-set-ingest";
import { OSF_WORKING_SET_VERSION } from "@/lib/integrations/cosmo/osf-working-set-schema";

export const instant = false;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = await ingestOsfWorkingSet(
      request.headers.get("authorization"),
      request.headers.get("x-contract-version"),
      body,
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof CosmoIngestError) {
      const status =
        error.code === "UNAUTHORIZED" ? 401 :
        error.code === "VALIDATION" ? 400 :
        error.code === "IDEMPOTENCY_CONFLICT" ? 409 :
        error.code === "COMPANY_MISMATCH" ? 403 : 400;
      return NextResponse.json({ error: error.code }, { status });
    }
    console.error("osf_working_set_ingest_failed", {
      event: "osf_working_set_ingest_failed",
      contract: OSF_WORKING_SET_VERSION,
      type: error instanceof Error ? error.name : "unknown",
    });
    return NextResponse.json({ error: "UNAVAILABLE" }, { status: 503 });
  }
}
