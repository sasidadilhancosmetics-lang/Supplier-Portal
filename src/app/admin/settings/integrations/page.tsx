import type { Metadata } from "next";
import Link from "next/link";

import { CatalogueCredentialForm } from "@/components/admin/integrations/catalogue-credential-form";
import { DurableCredentialForm } from "@/components/admin/integrations/durable-credential-form";
import { MockTestStatus } from "@/components/admin/integrations/mock-test-status";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { requireAdminPage } from "@/lib/auth/guards";
import { formatDateTime } from "@/lib/dates";
import { listAdminIntegrations } from "@/lib/integrations/outbound/admin";
import { cn } from "@/lib/utils";

import { revokeCosmoCredentialAction } from "./actions";

export const metadata: Metadata = { title: "Integrations" };
export const instant = false;

const providerName = { ERP_NEXT: "ERPNext", SHOPIFY: "Shopify" } as const;
const purposeLabel: Record<string, string> = {
  OSF_REQUIREMENTS: "Cosmo OS",
  OSF_WORKING_SET: "Cosmo OS (legacy board publisher)",
  COMPANY_CATALOGUE: "Catalogue (optional)",
};

export default async function IntegrationsPage() {
  const { companyId } = await requireAdminPage();
  const { connections, cosmo, catalogue, osfBoard, syncStates } = await listAdminIntegrations();
  const catalogueCredentials = cosmo.filter(({ purpose }) => purpose === "COMPANY_CATALOGUE");
  const syncByPurpose = new Map(syncStates.map((row) => [row.purpose, row]));

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <header>
        <p className="text-sm text-muted-foreground">Settings</p>
        <h1 className="text-3xl font-semibold tracking-tight">Integrations</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          Cosmo OS is Portal&apos;s only live external system. OSF is the source of truth for items — connect Cosmo once without picking a Cosmo company. Shopify and ERP sync stay in Cosmo.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          Portal company ID: <code className="select-all break-all text-foreground">{companyId}</code>
        </p>
      </header>

      <section aria-labelledby="sync-heading" className="space-y-4 rounded-lg border p-4 sm:p-5">
        <div className="space-y-1">
          <h2 id="sync-heading" className="text-lg font-medium">Cosmo OS</h2>
          <p className="text-sm text-muted-foreground">
            One connection to Cosmo. Cosmo <strong>Send to Supplier Portal</strong> uses the token below.
            Until Cosmo env is updated, upload the OSF spreadsheet on the OSF board instead.
          </p>
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-muted-foreground">OSF board items</dt>
            <dd className="font-medium">{osfBoard.itemCount}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Catalogue items</dt>
            <dd className="font-medium">{catalogue.itemCount}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">OSF board last sync</dt>
            <dd className="font-medium">
              {syncByPurpose.get("OSF_WORKING_SET")?.lastSuccessAt
                ? formatDateTime(syncByPurpose.get("OSF_WORKING_SET")!.lastSuccessAt!)
                : "Never"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Catalogue last sync</dt>
            <dd className="font-medium">
              {catalogue.latestSnapshotAt
                ? formatDateTime(catalogue.latestSnapshotAt)
                : syncByPurpose.get("COMPANY_CATALOGUE")?.lastSuccessAt
                  ? formatDateTime(syncByPurpose.get("COMPANY_CATALOGUE")!.lastSuccessAt!)
                  : "Never"}
            </dd>
          </div>
        </dl>
        {syncStates.some((row) => row.lastErrorCode) ? (
          <ul className="space-y-1 text-sm text-destructive">
            {syncStates.filter((row) => row.lastErrorCode).map((row) => (
              <li key={row.purpose}>
                {purposeLabel[row.purpose] ?? row.purpose}: {row.lastErrorCode}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Link href="/staff/osf" className="inline-flex min-h-11 items-center text-sm underline">
            Open OSF board
          </Link>
        </div>
        <DurableCredentialForm />
      </section>

      <section aria-labelledby="cosmo-heading" className="space-y-3">
        <h2 id="cosmo-heading" className="text-lg font-medium">Cosmo connection tokens</h2>
        <p className="text-sm text-muted-foreground">
          The Cosmo OS token does not expire. Creating a new connection rotates the previous one.
        </p>
        {cosmo.length === 0 ? <p className="text-sm text-muted-foreground">No inbound credentials configured.</p> : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {cosmo.map((credential) => (
              <li key={credential.id} className="min-w-0 rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium [overflow-wrap:anywhere]">{credential.name}</span>
                  <Badge variant="outline">{credential.status}</Badge>
                  <Badge variant="outline">
                    {purposeLabel[credential.purpose] ?? credential.purpose}
                  </Badge>
                  {credential.durable ? <Badge variant="outline">Durable</Badge> : null}
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  Last used {credential.lastUsedAt ? formatDateTime(credential.lastUsedAt) : "Never"}
                </p>
                <p className="text-sm text-muted-foreground">
                  Expires {credential.expiresAt ? formatDateTime(credential.expiresAt) : "Never"}
                </p>
                {credential.status === "Active" ? (
                  <form action={revokeCosmoCredentialAction} className="mt-3">
                    <input type="hidden" name="credentialId" value={credential.id} />
                    <button
                      type="submit"
                      className={cn(buttonVariants({ variant: "outline", className: "min-h-11" }))}
                    >
                      Revoke
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="fallback-heading" className="space-y-4 rounded-lg border border-dashed p-4 sm:p-5">
        <div className="space-y-1">
          <h2 id="fallback-heading" className="text-lg font-medium">Fallback: manual catalogue import</h2>
          <p className="text-sm text-muted-foreground">
            Use only when durable Cosmo catalogue sync is unavailable. Creates a one-hour credential for JSON export/send.
          </p>
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Imported catalogue items</dt>
            <dd className="font-medium">{catalogue.itemCount}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Latest imported snapshot</dt>
            <dd className="font-medium">{catalogue.latestSnapshotAt ? formatDateTime(catalogue.latestSnapshotAt) : "None yet"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Catalogue credential</dt>
            <dd className="font-medium">{catalogueCredentials.some(({ status }) => status === "Active") ? "Active" : "No active credential"}</dd>
          </div>
        </dl>
        <CatalogueCredentialForm />
      </section>

      {connections.length > 0 ? (
        <section aria-labelledby="legacy-heading" className="space-y-3 rounded-lg border border-dashed border-border p-4 sm:p-5">
          <div className="space-y-1">
            <h2 id="legacy-heading" className="text-lg font-medium">Legacy mock connections</h2>
            <p className="text-sm text-muted-foreground">
              Not used. These ERPNext and Shopify entries are mock-only leftovers. Portal does not call those providers.
            </p>
          </div>
          <ul className="grid gap-3 md:grid-cols-2">
            {connections.map((connection) => (
              <li key={connection.id} className="min-w-0">
                <Link
                  className="block min-h-11 space-y-2 rounded-lg border border-border p-4 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  href={`/admin/settings/integrations/${encodeURIComponent(connection.id)}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium [overflow-wrap:anywhere]">{connection.label}</span>
                    <Badge variant="outline">{providerName[connection.provider]}</Badge>
                    <Badge variant="outline">Not used</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{connection.origin}</p>
                  <MockTestStatus result={connection.lastMock} configVersion={connection.configVersion} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
