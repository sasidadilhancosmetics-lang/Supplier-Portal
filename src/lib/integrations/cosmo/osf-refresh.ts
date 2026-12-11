import "server-only"

import { z } from "zod"

const bindingSchema = z.strictObject({
  origin: z.url({ protocol: /^https$/ }),
  token: z.string().regex(/^[A-Za-z0-9_-]{32,256}$/),
})

/** Ask Cosmo OS to recompute the OSF from live ERP stock and push it back here. */
export async function requestCosmoOsfRefresh(companyId: string, request = fetch) {
  /** Shown to staff, so it must never include the setting itself. */
  let reason = "the sync setting is not valid"
  try {
    const decoded: unknown = JSON.parse(process.env.PORTAL_COSMO_OSF_REFRESH_JSON ?? "{}")
    const bindings = z.record(z.string(), z.unknown()).parse(decoded)
    if (!Object.hasOwn(bindings, companyId)) return "UNCONFIGURED" as const
    const { origin, token } = bindingSchema.parse(bindings[companyId])
    reason = "Cosmo OS could not be reached"
    const response = await request(
      new URL("/api/integrations/supplier-portal/v1/osf-refresh", origin),
      {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
        headers: { Authorization: "Bearer " + token, "X-Portal-Company-Id": companyId },
      },
    )
    if (response.status === 202) return "STARTED" as const
    reason =
      response.status === 401
        ? "Cosmo OS rejected the secret"
        : `Cosmo OS answered ${response.status}`
  } catch {
    // reason already says which step failed
  }
  console.error("[osf-refresh]", reason)
  return { failed: reason }
}
