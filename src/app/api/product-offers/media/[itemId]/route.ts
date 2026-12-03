import { NextResponse } from "next/server";

import { isAuthorizationError } from "@/lib/auth/errors";
import {
  isProductOfferDomainError,
} from "@/lib/product-offers/errors";
import { loadOfferMediaForViewer } from "@/lib/product-offers/queries";

export const instant = false;

type RouteContext = { params: Promise<{ itemId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { itemId } = await context.params;
    const media = await loadOfferMediaForViewer(itemId);
    const body = Buffer.from(media.bytes);
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": media.contentType,
        "Content-Length": String(media.byteSize),
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (error) {
    if (
      isAuthorizationError(error) ||
      (isProductOfferDomainError(error) && error.code === "NOT_FOUND")
    ) {
      return new NextResponse("Not found", { status: 404 });
    }
    throw error;
  }
}
