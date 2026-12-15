/**
 * Known staff permission codes used by guards and seeded into each company catalog.
 * Companies may add custom codes; guards for product features use these keys.
 */
export const SYSTEM_STAFF_PERMISSIONS = [
  { code: "MANAGE_SUPPLIERS", label: "Manage suppliers" },
  { code: "LINK_COSMO_SUPPLIERS", label: "Link Cosmo suppliers" },
  { code: "MANAGE_BRANDS", label: "Manage brands" },
  { code: "MANAGE_PRODUCTS", label: "Manage products" },
  { code: "MANAGE_REQUIREMENTS", label: "Manage requirements" },
  { code: "CONFIRM_REQUIREMENT", label: "Confirm requirements" },
  { code: "SEND_SUPPLIER_REQUEST", label: "Send supplier requests" },
  { code: "ALLOCATE_ORDER", label: "Allocate orders" },
  { code: "VERIFY_DELIVERY", label: "Verify deliveries" },
  { code: "ISSUE_GRN", label: "Issue GRNs" },
  { code: "REVIEW_PRODUCT_OFFER", label: "Review product offers" },
  { code: "APPROVE_PERFORMANCE_EXCEPTION", label: "Approve performance exceptions" },
  { code: "VIEW_REPORTS", label: "View reports" },
] as const

export type StaffPermissionCode = (typeof SYSTEM_STAFF_PERMISSIONS)[number]["code"]

export const SYSTEM_STAFF_PERMISSION_CODES: readonly StaffPermissionCode[] =
  SYSTEM_STAFF_PERMISSIONS.map((row) => row.code)

export function isSystemStaffPermissionCode(code: string): code is StaffPermissionCode {
  return (SYSTEM_STAFF_PERMISSION_CODES as readonly string[]).includes(code)
}
