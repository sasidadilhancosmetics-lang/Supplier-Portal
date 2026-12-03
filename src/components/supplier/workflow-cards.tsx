import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type SupplierWorkflowCard = {
  id: string;
  title: string;
  description: string;
  href: string;
  count?: number;
  emphasize?: boolean;
};

export function SupplierWorkflowCards({
  cards,
}: {
  cards: readonly SupplierWorkflowCard[];
}) {
  return (
    <section className="space-y-3" aria-labelledby="supplier-workflow-heading">
      <div className="space-y-1">
        <h2
          id="supplier-workflow-heading"
          className="text-lg font-semibold tracking-tight"
        >
          Quick actions
        </h2>
        <p className="text-sm text-muted-foreground">
          Tap a card to continue. New company requests show a count.
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => {
          const hasWork = Boolean(card.emphasize);
          return (
            <li key={card.id}>
              <Link
                href={card.href}
                prefetch={false}
                className={cn(
                  "relative flex h-full min-h-28 flex-col justify-between gap-4 overflow-hidden rounded-xl border p-4 transition-[border-color,box-shadow] duration-150",
                  "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                  "motion-reduce:transition-none",
                  hasWork
                    ? "border-primary/40 bg-[radial-gradient(120%_90%_at_0%_0%,color-mix(in_srgb,#39FF14_22%,transparent),transparent_55%),linear-gradient(165deg,#0a0a0a_0%,#121212_48%,#0d1a0d_100%)] shadow-[0_0_0_1px_rgba(57,255,20,0.08),0_0_28px_-8px_rgba(57,255,20,0.35)] hover:border-primary/60"
                    : "border-border/80 bg-card hover:border-primary/40",
                )}
              >
                {hasWork ? (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute -right-10 top-0 size-28 rounded-full bg-primary/15 blur-2xl"
                  />
                ) : null}
                <div className="relative space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <p
                      className={cn(
                        "text-base font-semibold tracking-tight",
                        hasWork && "text-white",
                      )}
                    >
                      {card.title}
                    </p>
                    {typeof card.count === "number" && card.count > 0 ? (
                      <Badge className="shrink-0 tabular-nums shadow-[0_0_12px_rgba(57,255,20,0.35)]">
                        {card.count}
                      </Badge>
                    ) : null}
                  </div>
                  <p
                    className={cn(
                      "text-sm leading-5",
                      hasWork ? "text-white/70" : "text-muted-foreground",
                    )}
                  >
                    {card.description}
                  </p>
                </div>
                <span
                  className={cn(
                    "relative inline-flex min-h-11 items-center justify-center rounded-md px-3 text-sm font-medium",
                    hasWork
                      ? "bg-primary text-primary-foreground shadow-[0_0_18px_rgba(57,255,20,0.35)]"
                      : "border border-border bg-background",
                  )}
                >
                  Open
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
