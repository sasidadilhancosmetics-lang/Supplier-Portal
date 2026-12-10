import "server-only"

import { z } from "zod"

const bindingSchema = z.strictObject({
  origin: z.url({ protocol: /^https$/ }),
  token: z.string().regex(/^[A-Za-z0-9_-]{32,256}$/),
})

/** Ask Cosmo OS to recompute the OSF from live ERP stock and push it back here. */
export async function requestCosmoOsfRefresh(companyId: string, request = fetch) {
  try {
    const decoded: unknown = JSON.parse(process.env.PORTAL_COSMO_OSF_REFRESH_JSON ?? "{}")
    const bindings = z.record(z.string(), z.unknown()).parse(decoded)
    if (!Object.hasOwn(bindings, companyId)) return "UNCONFIGURED" as const
    const { origin, token } = bindingSchema.parse(bindings[companyId])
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
    return response.status === 202 ? ("STARTED" as const) : ("UNAVAILABLE" as const)
  } catch {
    return "UNAVAILABLE" as const
  }
}
