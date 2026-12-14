-- Staff roles + company permission catalog + staff invitations.
-- DO NOT APPLY without explicit Neon development approval.

-- 1) New tables
CREATE TABLE "StaffAccessPermission" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StaffAccessPermission_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffRole" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StaffRole_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffRolePermission" (
    "id" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "permissionId" TEXT NOT NULL,
    CONSTRAINT "StaffRolePermission_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "UserStaffRole" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserStaffRole_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffInvitation" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "invitedEmail" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "invitedByUserId" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "acceptedUserId" TEXT,
    "revokedAt" TIMESTAMP(3),
    "revokedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StaffInvitation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StaffInvitationRole" (
    "id" TEXT NOT NULL,
    "invitationId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    CONSTRAINT "StaffInvitationRole_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StaffAccessPermission_companyId_code_key" ON "StaffAccessPermission"("companyId", "code");
CREATE INDEX "StaffAccessPermission_companyId_idx" ON "StaffAccessPermission"("companyId");
CREATE UNIQUE INDEX "StaffRole_companyId_name_key" ON "StaffRole"("companyId", "name");
CREATE INDEX "StaffRole_companyId_idx" ON "StaffRole"("companyId");
CREATE UNIQUE INDEX "StaffRolePermission_roleId_permissionId_key" ON "StaffRolePermission"("roleId", "permissionId");
CREATE INDEX "StaffRolePermission_permissionId_idx" ON "StaffRolePermission"("permissionId");
CREATE UNIQUE INDEX "UserStaffRole_userId_roleId_key" ON "UserStaffRole"("userId", "roleId");
CREATE INDEX "UserStaffRole_roleId_idx" ON "UserStaffRole"("roleId");
CREATE UNIQUE INDEX "StaffInvitation_tokenHash_key" ON "StaffInvitation"("tokenHash");
CREATE INDEX "StaffInvitation_companyId_invitedEmail_status_idx" ON "StaffInvitation"("companyId", "invitedEmail", "status");
CREATE INDEX "StaffInvitation_expiresAt_status_idx" ON "StaffInvitation"("expiresAt", "status");
CREATE UNIQUE INDEX "StaffInvitationRole_invitationId_roleId_key" ON "StaffInvitationRole"("invitationId", "roleId");
CREATE INDEX "StaffInvitationRole_roleId_idx" ON "StaffInvitationRole"("roleId");

ALTER TABLE "StaffAccessPermission" ADD CONSTRAINT "StaffAccessPermission_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StaffRole" ADD CONSTRAINT "StaffRole_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StaffRolePermission" ADD CONSTRAINT "StaffRolePermission_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "StaffRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffRolePermission" ADD CONSTRAINT "StaffRolePermission_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "StaffAccessPermission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "UserStaffRole" ADD CONSTRAINT "UserStaffRole_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserStaffRole" ADD CONSTRAINT "UserStaffRole_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "StaffRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffInvitation" ADD CONSTRAINT "StaffInvitation_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StaffInvitation" ADD CONSTRAINT "StaffInvitation_invitedByUserId_fkey" FOREIGN KEY ("invitedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StaffInvitation" ADD CONSTRAINT "StaffInvitation_acceptedUserId_fkey" FOREIGN KEY ("acceptedUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StaffInvitation" ADD CONSTRAINT "StaffInvitation_revokedByUserId_fkey" FOREIGN KEY ("revokedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StaffInvitationRole" ADD CONSTRAINT "StaffInvitationRole_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "StaffInvitation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StaffInvitationRole" ADD CONSTRAINT "StaffInvitationRole_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "StaffRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 2) Seed system permissions for every company
INSERT INTO "StaffAccessPermission" ("id", "companyId", "code", "label", "isSystem", "createdAt", "updatedAt")
SELECT
  md5(c."id" || ':' || v.code),
  c."id",
  v.code,
  v.label,
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Company" c
CROSS JOIN (
  VALUES
    ('MANAGE_SUPPLIERS', 'Manage suppliers'),
    ('MANAGE_BRANDS', 'Manage brands'),
    ('MANAGE_PRODUCTS', 'Manage products'),
    ('MANAGE_REQUIREMENTS', 'Manage requirements'),
    ('CONFIRM_REQUIREMENT', 'Confirm requirements'),
    ('SEND_SUPPLIER_REQUEST', 'Send supplier requests'),
    ('ALLOCATE_ORDER', 'Allocate orders'),
    ('VERIFY_DELIVERY', 'Verify deliveries'),
    ('ISSUE_GRN', 'Issue GRNs'),
    ('REVIEW_PRODUCT_OFFER', 'Review product offers'),
    ('APPROVE_PERFORMANCE_EXCEPTION', 'Approve performance exceptions'),
    ('VIEW_REPORTS', 'View reports')
) AS v(code, label);

-- 3) Backfill one role per STAFF user that had grants (preserves exact sets)
INSERT INTO "StaffRole" ("id", "companyId", "name", "description", "createdAt", "updatedAt")
SELECT
  md5('legacy-role:' || u."id"),
  u."companyId",
  'Legacy access — ' || left(u."email", 40),
  'Backfilled from StaffPermission before role management',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "User" u
WHERE u."role" = 'STAFF'
  AND EXISTS (SELECT 1 FROM "StaffPermission" sp WHERE sp."userId" = u."id");

INSERT INTO "StaffRolePermission" ("id", "roleId", "permissionId")
SELECT
  md5(r."id" || ':' || p."id"),
  r."id",
  p."id"
FROM "User" u
JOIN "StaffRole" r ON r."id" = md5('legacy-role:' || u."id")
JOIN "StaffPermission" sp ON sp."userId" = u."id"
JOIN "StaffAccessPermission" p ON p."companyId" = u."companyId" AND p."code" = sp."code"::text;

INSERT INTO "UserStaffRole" ("id", "userId", "roleId", "createdAt")
SELECT
  md5('usr:' || u."id" || ':' || r."id"),
  u."id",
  r."id",
  CURRENT_TIMESTAMP
FROM "User" u
JOIN "StaffRole" r ON r."id" = md5('legacy-role:' || u."id");

-- 4) Drop legacy grants + enum
DROP TABLE IF EXISTS "StaffPermission";
DROP TYPE IF EXISTS "StaffPermissionCode";
