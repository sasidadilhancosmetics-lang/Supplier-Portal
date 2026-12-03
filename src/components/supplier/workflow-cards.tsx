import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type SupplierWorkflowCard = {
  id: string;
  step: number;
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
          Your steps
        </h2>
        <p className="text-sm text-muted-foreground">
          Simple cards for mobile. Open one step at a time.
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <li key={card.id}>
            <Link
              href={card.href}
              prefetch={false}
              className={cn(
                "flex h-full min-h-28 flex-col justify-between gap-4 rounded-xl border bg-card p-4 transition-colors duration-150",
                "hover:border-primary/50 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                "motion-reduce:transition-none",
                card.emphasize && "border-primary/50 bg-primary/10",
              )}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Step {card.step}
                  </p>
                  {typeof card.count === "number" && card.count > 0 ? (
                    <Badge variant="secondary" className="tabular-nums">
                      {card.count}
                    </Badge>
                  ) : null}
                </div>
                <p className="text-base font-semibold tracking-tight">
                  {card.title}
                </p>
                <p className="text-sm leading-5 text-muted-foreground">
                  {card.description}
                </p>
              </div>
              <span
                className={cn(
                  "inline-flex min-h-11 items-center justify-center rounded-md px-3 text-sm font-medium",
                  card.emphasize
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-background",
                )}
              >
                Open
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
