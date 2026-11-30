import type { Metadata } from "next";
import Link from "next/link";

import { CatalogueCredentialForm } from "@/components/admin/integrations/catalogue-credential-form";
import { MockTestStatus } from "@/components/admin/integrations/mock-test-status";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/dates";
import { listAdminIntegrations } from "@/lib/integrations/outbound/admin";

export const metadata: Metadata = { title: "Integrations" };
export const instant = false;

const providerName = { ERP_NEXT: "ERPNext", SHOPIFY: "Shopify" } as const;

export default async function IntegrationsPage() {
  const { connections, cosmo, catalogue } = await listAdminIntegrations();
  const catalogueCredentials = cosmo.filter(({ purpose }) => purpose === "COMPANY_CATALOGUE");
  return (
    <div className="flex min-w-0 flex-col gap-8">
      <header>
        <p className="text-sm text-muted-foreground">Settings</p>
        <h1 className="text-3xl font-semibold tracking-tight">Integrations</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          Cosmo OS is Portal&apos;s only live external system. Products, company prices, photos, OSF requirements and optional purchase history come from Cosmo. Shopify and ERP sync stay in Cosmo.
        </p>
      </header>

      <section aria-labelledby="catalogue-heading" className="space-y-4 rounded-lg border p-4 sm:p-5">
        <div className="space-y-1">
          <h2 id="catalogue-heading" className="text-lg font-medium">Cosmo catalogue import</h2>
          <p className="text-sm text-muted-foreground">Cosmo supplies your products, company prices and Shopify photos.</p>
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
        <Link href="/staff/products" className="inline-flex min-h-11 items-center text-sm underline">View imported products</Link>
      </section>

      <section aria-labelledby="cosmo-heading" className="space-y-3">
        <h2 id="cosmo-heading" className="text-lg font-medium">Cosmo OS inbound</h2>
        <p className="text-sm text-muted-foreground">
          Inbound credentials authorize Cosmo catalogue and OSF requirement imports. Media refresh and purchase history use Cosmo read bindings, not direct ERP or Shopify connections.
        </p>
        {cosmo.length === 0 ? <p className="text-sm text-muted-foreground">No inbound credentials configured.</p> : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {cosmo.map((credential) => (
              <li key={credential.id} className="min-w-0 rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium [overflow-wrap:anywhere]">{credential.name}</span>
                  <Badge variant="outline">{credential.status}</Badge>
                  <Badge variant="outline">{credential.purpose === "COMPANY_CATALOGUE" ? "Catalogue" : "OSF requirements"}</Badge>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">Last used {credential.lastUsedAt ? formatDateTime(credential.lastUsedAt) : "Never"}</p>
                <p className="text-sm text-muted-foreground">Expires {credential.expiresAt ? formatDateTime(credential.expiresAt) : "Never"}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {connections.length > 0 ? (
        <section aria-labelledby="legacy-heading" className="space-y-3 rounded-lg border border-dashed border-border p-4 sm:p-5">
          <div className="space-y-1">
            <h2 id="legacy-heading" className="text-lg font-medium">Legacy mock connections</h2>
            <p className="text-sm text-muted-foreground">
              Not used. These ERPNext and Shopify entries are mock-only leftovers. Portal does not call those providers. Prefer Cosmo integrations above; do not add new connections.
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
