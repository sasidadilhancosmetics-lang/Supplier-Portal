import { createHash } from "node:crypto";

import type { Prisma } from "@/generated/prisma/client";

import {
  PRODUCT_OFFER_ACCEPT_IDEMPOTENCY_TTL_MS,
  acceptIdempotencyScope,
} from "./constants";
import { ProductOfferDomainError } from "./errors";
import {
  canonicalAcceptPayload,
  type AcceptProductOfferInput,
} from "./schema";

export type AcceptIdempotencyResult = {
  purchaseOrderId: string;
  orderNumber: string;
  productOfferId: string;
};

type Stored = {
  status: "pending" | "complete";
  requestHash: string;
  result?: AcceptIdempotencyResult;
};

export function hashAcceptPayload(input: AcceptProductOfferInput) {
  return createHash("sha256")
    .update(JSON.stringify(canonicalAcceptPayload(input)))
    .digest("hex");
}

function parseStored(json: Prisma.JsonValue | null): Stored | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  const obj = json as Record<string, unknown>;
  if (obj.status !== "pending" && obj.status !== "complete") return null;
  if (typeof obj.requestHash !== "string") return null;
  if (obj.status === "complete") {
    const result = obj.result;
    if (
      !result ||
      typeof result !== "object" ||
      Array.isArray(result) ||
      typeof (result as { purchaseOrderId?: unknown }).purchaseOrderId !==
        "string" ||
      typeof (result as { orderNumber?: unknown }).orderNumber !== "string" ||
      typeof (result as { productOfferId?: unknown }).productOfferId !== "string"
    ) {
      return null;
    }
  }
  return obj as unknown as Stored;
}

export async function claimAcceptIdempotency(
  tx: Prisma.TransactionClient,
  args: {
    actorUserId: string;
    idempotencyKey: string;
    requestHash: string;
  },
): Promise<
  | { kind: "claimed" }
  | { kind: "replay"; result: AcceptIdempotencyResult }
> {
  const scope = acceptIdempotencyScope(args.actorUserId);
  const existing = await tx.idempotencyKey.findUnique({
    where: { scope_key: { scope, key: args.idempotencyKey } },
  });
  if (existing) {
    if (existing.expiresAt && existing.expiresAt.getTime() < Date.now()) {
      await tx.idempotencyKey.delete({ where: { id: existing.id } });
    } else {
      const stored = parseStored(existing.responseJson);
      if (!stored || stored.requestHash !== args.requestHash) {
        throw new ProductOfferDomainError(
          "IDEMPOTENCY_CONFLICT",
          "This accept key was already used with a different payload.",
        );
      }
      if (stored.status === "complete" && stored.result) {
        return { kind: "replay", result: stored.result };
      }
      throw new ProductOfferDomainError(
        "CONFLICT",
        "Accept is already in progress for this key.",
        { retryable: true },
      );
    }
  }

  await tx.idempotencyKey.create({
    data: {
      scope,
      key: args.idempotencyKey,
      expiresAt: new Date(Date.now() + PRODUCT_OFFER_ACCEPT_IDEMPOTENCY_TTL_MS),
      responseJson: {
        status: "pending",
        requestHash: args.requestHash,
      },
    },
  });
  return { kind: "claimed" };
}

export async function completeAcceptIdempotency(
  tx: Prisma.TransactionClient,
  args: {
    actorUserId: string;
    idempotencyKey: string;
    requestHash: string;
    result: AcceptIdempotencyResult;
  },
) {
  const scope = acceptIdempotencyScope(args.actorUserId);
  await tx.idempotencyKey.update({
    where: { scope_key: { scope, key: args.idempotencyKey } },
    data: {
      responseJson: {
        status: "complete",
        requestHash: args.requestHash,
        result: args.result,
      },
    },
  });
}
