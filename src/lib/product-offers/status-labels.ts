import type { ProductOfferStatus } from "@/generated/prisma/client";

export function productOfferStatusLabel(status: ProductOfferStatus | string) {
  switch (status) {
    case "DRAFT":
      return "Draft";
    case "SUBMITTED":
      return "Waiting";
    case "STAFF_INTERESTED":
      return "Interested";
    case "STAFF_NOT_INTERESTED":
      return "Rejected";
    case "SUPPLIER_RECONFIRMED":
      return "Reconfirmed";
    case "ACCEPTED":
      return "Accepted";
    case "CONVERTED_TO_ORDER":
      return "Order placed";
    case "EXPIRED":
      return "Expired";
    case "CANCELLED":
      return "Cancelled";
    default:
      return status;
  }
}

export function formatOfferDelivery(args: {
  deliveryImmediate: boolean;
  availableDate: Date | string | null;
}) {
  if (args.deliveryImmediate) return "Immediate";
  if (!args.availableDate) return "—";
  const date =
    args.availableDate instanceof Date
      ? args.availableDate
      : new Date(args.availableDate);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}
