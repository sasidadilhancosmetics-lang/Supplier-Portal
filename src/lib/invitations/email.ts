import "server-only"

/**
 * Emails the accept link through Maileroo. Returns false when unconfigured or refused,
 * so the caller can tell the admin to send the link by hand.
 */
export async function sendInviteEmail(to: string, acceptUrl: string): Promise<boolean> {
  const apiKey = process.env.MAILEROO_API_KEY
  const from = process.env.MAILEROO_FROM_EMAIL
  if (!apiKey || !from) return false
  try {
    const response = await fetch("https://smtp.maileroo.com/api/v2/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: { address: from, display_name: "Supplier Portal" },
        to: [{ address: to }],
        subject: "Your Supplier Portal invitation",
        plain: `You have been invited to Supplier Portal.\n\nOpen this link and sign in with ${to}:\n${acceptUrl}\n\nIf you were not expecting this, ignore this email.`,
      }),
      signal: AbortSignal.timeout(10_000),
    })
    // Status only: the request holds the key and the one-time link.
    // Maileroo reports the outcome in `success`, so check it even on a 200.
    const sent = response.ok && (await response.json()).success === true
    if (!sent) console.error("invite_email_failed", { status: response.status })
    return sent
  } catch (error) {
    console.error("invite_email_failed", { type: error instanceof Error ? error.name : "unknown" })
    return false
  }
}
