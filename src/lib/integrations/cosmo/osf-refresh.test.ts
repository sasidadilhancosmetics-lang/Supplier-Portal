import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))

import { requestCosmoOsfRefresh } from "./osf-refresh"

const binding = { origin: "https://cosmo.example.com", token: "a".repeat(40) }

describe("requestCosmoOsfRefresh", () => {
  afterEach(() => vi.unstubAllEnvs())

  const configure = (value: unknown) =>
    vi.stubEnv("PORTAL_COSMO_OSF_REFRESH_JSON", JSON.stringify({ co_1: value }))

  it("posts to Cosmo with this company's credential", async () => {
    configure(binding)
    const request = vi.fn(async () => new Response(null, { status: 202 }))
    expect(await requestCosmoOsfRefresh("co_1", request)).toBe("STARTED")
    expect(String(request.mock.calls[0])).toContain("/v1/osf-refresh")
  })

  it("does not call out for an unconfigured company", async () => {
    configure(binding)
    const request = vi.fn()
    expect(await requestCosmoOsfRefresh("co_2", request)).toBe("UNCONFIGURED")
    expect(request).not.toHaveBeenCalled()
  })

  it("never sends the token over plain http, and reports rejections", async () => {
    const request = vi.fn(async () => new Response(null, { status: 401 }))
    configure({ ...binding, origin: "http://cosmo.example.com" })
    expect(await requestCosmoOsfRefresh("co_1", request)).toEqual({
      failed: "the sync setting is not valid",
    })
    expect(request).not.toHaveBeenCalled()
    configure(binding)
    expect(await requestCosmoOsfRefresh("co_1", request)).toEqual({
      failed: "Cosmo OS rejected the secret",
    })
  })
})
