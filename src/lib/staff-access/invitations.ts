import "server-only"

import { AuthorizationError } from "@/lib/auth/errors"
import { requireCanManageStaffPermissions } from "@/lib/auth/guards"
import { resolveAuth0Issuer } from "@/lib/auth/issuer"
import { getAuth0Session } from "@/lib/auth/auth0-session"
import { prisma } from "@/lib/db"
import { createId } from "@/lib/id"
import {
  generateInviteToken,
  hashInviteToken,
  inviteExpiresAt,
  normalizeEmail,
} from "@/lib/invitations/crypto"
import { InvitationError } from "@/lib/invitations/errors"
import { buildInviteAcceptPath } from "@/lib/invitations/redirects"
import { sendInviteEmail } from "@/lib/invitations/email"
import { emailsMatchForInvite, invitationEffectiveStatus } from "@/lib/invitations/rules"

import { writeAuditLog } from "@/lib/audit"

import { ADMIN_ACCESS_ROLE_NAME, ensureAdminAccessRole } from "./admin-role"
import { StaffAccessError } from "./errors"
import { ensureCompanySystemPermissions } from "./seed"

const AUTH0_PROVIDER = "auth0"

function resolveIssuer(sessionUser: Record<string, unknown>): string {
  const issuer = resolveAuth0Issuer(sessionUser)
  if (!issuer) {
    throw new InvitationError("VALIDATION", "Auth0 issuer is unavailable.")
  }
  return issuer
}

export async function createStaffInvitation(args: {
  email: string
  roleIds?: string[]
  /** Full admin access (User.role ADMIN) once the invitation is accepted. */
  asAdmin?: boolean
}) {
  const admin = await requireCanManageStaffPermissions()
  await ensureCompanySystemPermissions(admin.companyId)
  const email = normalizeEmail(args.email)
  if (!email || !email.includes("@")) {
    throw new StaffAccessError("VALIDATION", "Enter a valid email address.")
  }

  const roleIds = [...new Set(args.roleIds ?? [])]
  if (roleIds.length) {
    const count = await prisma.staffRole.count({
      where: { companyId: admin.companyId, id: { in: roleIds } },
    })
    if (count !== roleIds.length) {
      throw new StaffAccessError("VALIDATION", "One or more roles are invalid.")
    }
  }
  if (args.asAdmin) roleIds.push(await ensureAdminAccessRole(admin.companyId))

  const existingUser = await prisma.user.findFirst({
    where: { companyId: admin.companyId, email },
    select: { id: true, role: true },
  })
  if (existingUser && existingUser.role !== "STAFF") {
    throw new StaffAccessError(
      "CONFLICT",
      "That email already belongs to a non-staff portal user.",
    )
  }

  const pending = await prisma.staffInvitation.findFirst({
    where: {
      companyId: admin.companyId,
      invitedEmail: email,
      status: "PENDING",
      expiresAt: { gt: new Date() },
    },
    select: { id: true },
  })
  if (pending) {
    throw new StaffAccessError(
      "CONFLICT",
      "A pending invitation already exists for that email.",
    )
  }

  const token = generateInviteToken()
  const tokenHash = hashInviteToken(token)
  const expiresAt = inviteExpiresAt()
  const invitationId = createId()

  await prisma.staffInvitation.create({
    data: {
      id: invitationId,
      companyId: admin.companyId,
      invitedEmail: email,
      tokenHash,
      expiresAt,
      invitedByUserId: admin.id,
      roles: {
        create: roleIds.map((roleId) => ({
          id: createId(),
          roleId,
        })),
      },
    },
  })

  const appBase = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(
    /\/$/,
    "",
  )
  const acceptPath = buildInviteAcceptPath(token)

  const acceptUrl = `${appBase}${acceptPath}`
  return { invitationId, expiresAt, acceptUrl, emailed: await sendInviteEmail(email, acceptUrl) }
}

export async function revokeStaffInvitation(invitationId: string) {
  const admin = await requireCanManageStaffPermissions()
  const invitation = await prisma.staffInvitation.findFirst({
    where: { id: invitationId, companyId: admin.companyId },
  })
  if (!invitation) throw new StaffAccessError("NOT_FOUND", "Invitation not found.")
  if (invitation.status !== "PENDING") {
    throw new StaffAccessError("VALIDATION", "Only pending invitations can be revoked.")
  }

  await prisma.staffInvitation.update({
    where: { id: invitation.id },
    data: {
      status: "REVOKED",
      revokedAt: new Date(),
      revokedByUserId: admin.id,
    },
  })
  return { id: invitation.id }
}

/** Accept staff or supplier invite by token (staff checked first). */
export async function acceptStaffInvitation(rawToken: string) {
  if (!rawToken || rawToken.length < 16) {
    throw new InvitationError("VALIDATION", "Invitation token is invalid.")
  }

  let session
  try {
    session = await getAuth0Session()
  } catch {
    throw new AuthorizationError("UNAUTHENTICATED")
  }
  if (!session?.user?.sub) {
    throw new AuthorizationError("UNAUTHENTICATED")
  }

  const authEmail =
    typeof session.user.email === "string" ? session.user.email : null
  // No email_verified check: the one-time link was emailed to this address, and the
  // signed-in email must still match it.

  const tokenHash = hashInviteToken(rawToken)
  const now = new Date()

  return prisma.$transaction(async (tx) => {
    const invitation = await tx.staffInvitation.findUnique({
      where: { tokenHash },
      include: { roles: { select: { roleId: true, role: { select: { name: true } } } } },
    })
    if (!invitation) {
      return null
    }

    const effective = invitationEffectiveStatus({
      status: invitation.status,
      expiresAt: invitation.expiresAt,
      now,
    })
    if (effective === "REVOKED") {
      throw new InvitationError("REVOKED", "This invitation was revoked.")
    }
    if (effective === "EXPIRED") {
      throw new InvitationError("EXPIRED", "This invitation has expired.")
    }

    const makesAdmin = invitation.roles.some((row) => row.role.name === ADMIN_ACCESS_ROLE_NAME)

    if (invitation.status === "ACCEPTED") {
      if (invitation.acceptedUserId) {
        const existingLink = await tx.externalIdentity.findFirst({
          where: {
            userId: invitation.acceptedUserId,
            provider: AUTH0_PROVIDER,
            providerSubject: session.user.sub,
          },
        })
        if (existingLink) {
          return {
            kind: "staff" as const,
            userId: invitation.acceptedUserId,
            alreadyAccepted: true,
            admin: makesAdmin,
          }
        }
      }
      throw new InvitationError(
        "ALREADY_ACCEPTED",
        "This invitation was already accepted.",
      )
    }

    if (!emailsMatchForInvite(invitation.invitedEmail, authEmail)) {
      throw new InvitationError(
        "EMAIL_MISMATCH",
        "Sign in with the invited email address to accept this invitation.",
      )
    }

    const issuer = resolveIssuer(session.user as Record<string, unknown>)
    const existingIdentity = await tx.externalIdentity.findUnique({
      where: {
        provider_providerIssuer_providerSubject: {
          provider: AUTH0_PROVIDER,
          providerIssuer: issuer,
          providerSubject: session.user.sub,
        },
      },
      include: { user: true },
    })

    if (
      existingIdentity &&
      (existingIdentity.user.role !== "STAFF" ||
        existingIdentity.user.companyId !== invitation.companyId)
    ) {
      throw new InvitationError(
        "IDENTITY_IN_USE",
        "This Auth0 account is already linked to a different portal user.",
      )
    }

    let userId = existingIdentity?.userId
    if (!userId) {
      const byEmail = await tx.user.findFirst({
        where: { companyId: invitation.companyId, email: invitation.invitedEmail },
      })
      if (byEmail && byEmail.role !== "STAFF") {
        throw new InvitationError(
          "IDENTITY_IN_USE",
          "That email is already used by another portal account.",
        )
      }
      if (byEmail) {
        userId = byEmail.id
      } else {
        userId = createId()
        await tx.user.create({
          data: {
            id: userId,
            companyId: invitation.companyId,
            role: "STAFF",
            email: invitation.invitedEmail,
            isActive: true,
          },
        })
      }
      await tx.externalIdentity.create({
        data: {
          id: createId(),
          userId,
          provider: AUTH0_PROVIDER,
          providerIssuer: issuer,
          providerSubject: session.user.sub,
        },
      })
    }

    if (makesAdmin) {
      await tx.user.update({ where: { id: userId }, data: { role: "ADMIN" } })
      await writeAuditLog({
        tx,
        actorUserId: userId,
        entityType: "User",
        entityId: userId,
        action: "ADMIN_ACCESS_GRANTED",
        afterJson: { userId, invitationId: invitation.id, role: "ADMIN" },
      })
    }

    const roleIds = invitation.roles
      .filter((row) => row.role.name !== ADMIN_ACCESS_ROLE_NAME)
      .map((row) => row.roleId)
    if (roleIds.length) {
      await tx.userStaffRole.deleteMany({ where: { userId } })
      await tx.userStaffRole.createMany({
        data: roleIds.map((roleId) => ({
          id: createId(),
          userId,
          roleId,
        })),
      })
    }

    await tx.staffInvitation.update({
      where: { id: invitation.id },
      data: {
        status: "ACCEPTED",
        acceptedAt: now,
        acceptedUserId: userId,
      },
    })

    return { kind: "staff" as const, userId, alreadyAccepted: false, admin: makesAdmin }
  })
}
