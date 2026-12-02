import type { Metadata } from "next";
import Link from "next/link";

import { OsfBoardUpload } from "@/components/staff/osf-board-upload";
import { OsfImportStatusBadge } from "@/components/staff/osf-import-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { listOsfImportsForCompany } from "@/lib/osf-imports/queries";
import { cn } from "@/lib/utils";

export const instant = false;

export const metadata: Metadata = {
  title: "OSF imports",
  description: "Upload OSF spreadsheets and view Cosmo Send history.",
};

export default async function OsfImportsListPage() {
  const imports = await listOsfImportsForCompany();

  return (
    <div className="flex flex-col gap-8">
      <div className="flex max-w-2xl flex-col gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">OSF imports</h1>
        <p className="text-base leading-7 text-muted-foreground">
          Upload a Cosmo OSF spreadsheet to refresh the ordering board. Cosmo Send
          chunks appear below as a history log only — purchasing starts on the OSF
          board, not from these rows.
        </p>
      </div>

      <OsfBoardUpload />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Cosmo Send log</h2>
        <Link href="/staff/osf" className="inline-flex min-h-11 items-center text-sm underline">
          Open OSF board
        </Link>
      </div>

      {imports.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No Cosmo Send history yet. Upload a spreadsheet above, or wait for Cosmo Send.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {imports.map((row) => {
            const boardOnly = row.requirementCount === 0;
            return (
              <li
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {boardOnly ? (
                      <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                        Board updated
                      </span>
                    ) : (
                      <OsfImportStatusBadge status={row.status} />
                    )}
                    <span className="text-sm text-muted-foreground">
                      {new Date(row.receivedAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="truncate text-sm text-muted-foreground">
                    {row.lineCount} lines
                    {boardOnly
                      ? " · board refresh chunk"
                      : ` · ${row.requirementCount} brand drafts`}
                  </p>
                </div>
                {boardOnly ? null : (
                  <Link
                    href={`/staff/osf-imports/${row.id}`}
                    className={cn(buttonVariants({ className: "min-h-11" }))}
                  >
                    Open review
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Link
        href="/staff"
        className={cn(
          buttonVariants({ variant: "outline", className: "min-h-11 w-fit" }),
        )}
      >
        Back to staff
      </Link>
    </div>
  );
}
