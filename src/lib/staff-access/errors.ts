export type StaffAccessErrorCode =
  | "VALIDATION"
  | "NOT_FOUND"
  | "CONFLICT"
  | "FORBIDDEN"

export class StaffAccessError extends Error {
  readonly code: StaffAccessErrorCode

  constructor(code: StaffAccessErrorCode, message: string) {
    super(message)
    this.name = "StaffAccessError"
    this.code = code
  }
}

export function isStaffAccessError(error: unknown): error is StaffAccessError {
  return error instanceof StaffAccessError
}

export function staffAccessErrorMessage(error: unknown): string {
  if (isStaffAccessError(error)) return error.message
  return "Unable to update staff access."
}
