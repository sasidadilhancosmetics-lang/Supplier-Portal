import { afterEach, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))

import { sendInviteEmail } from "./email"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it("sends only when configured, and reports refusals instead of throwing", async () => {
  const fetchMock = vi.fn()
  vi.stubGlobal("fetch", fetchMock)
  vi.spyOn(console, "error").mockImplementation(() => {})
  vi.stubEnv("MAILEROO_API_KEY", "")
  expect(await sendInviteEmail("a@example.com", "https://x/invite")).toBe(false)
  expect(fetchMock).not.toHaveBeenCalled()

  vi.stubEnv("MAILEROO_API_KEY", "test-key")
  vi.stubEnv("MAILEROO_FROM_EMAIL", "portal@example.com")
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ success: true }) })
  expect(await sendInviteEmail("a@example.com", "https://x/invite")).toBe(true)
  expect(JSON.parse(fetchMock.mock.calls[0][1].body).to).toEqual([{ address: "a@example.com" }])
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ success: false }) })
  expect(await sendInviteEmail("a@example.com", "https://x/invite")).toBe(false)
  fetchMock.mockResolvedValueOnce({ ok: false, status: 403 })
  expect(await sendInviteEmail("a@example.com", "https://x/invite")).toBe(false)
  fetchMock.mockRejectedValueOnce(new Error("offline"))
  expect(await sendInviteEmail("a@example.com", "https://x/invite")).toBe(false)
})
