import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";
import { PageHeader } from "@/components/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { useExpiryAlerts } from "@/hooks/useExpiryAlerts";
import { ExpiryPanel } from "@/components/archive/Expiry";
import { ArchiveDocs } from "@/components/archive/ArchiveDocs";
import { Employees } from "@/components/archive/Employees";
import { COMPANY_DOC_TYPES } from "@/lib/archive";
import type { ListFilters } from "@/components/archive/fields";

const TABS = ["avisos", "empresa", "funcionarios"] as const;
type Search = { tab?: string; q?: string; sit?: string };
const text = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const clean = (s: { tab: string | undefined; q: string | undefined; sit: string | undefined }): Search => ({
  ...(s.tab ? { tab: s.tab } : {}), ...(s.q ? { q: s.q } : {}), ...(s.sit ? { sit: s.sit } : {}),
});

export const Route = createFileRoute("/_authenticated/rh")({
  head: () => pageHead("RH/Administrativo", "Documentos da empresa, funcionários e avisos de vencimento."),
  validateSearch: (s: Record<string, unknown>): Search => clean({ tab: text(s["tab"]), q: text(s["q"]), sit: text(s["sit"]) }),
  component: RhPage,
});

function RhPage() {
  const { isAdmin } = useAuth();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const tab = TABS.find((t) => t === search.tab) ?? "avisos";
  const filters: ListFilters = { q: search.q ?? "", sit: search.sit ?? "", dono: "" };
  const onFilters = (p: Partial<ListFilters>) => void navigate({ to: ".", replace: true, search: (prev) => clean({ tab: prev.tab, q: "q" in p ? p.q : prev.q, sit: "sit" in p ? p.sit : prev.sit }) });
  const alerts = useExpiryAlerts();

  if (!isAdmin) return <div className="rounded-md border bg-card p-6 text-sm text-muted-foreground">O RH/Administrativo é restrito aos administradores.</div>;
  return (
    <div>
      <PageHeader title="RH/Administrativo" subtitle={`Documentos da empresa e funcionários · ${alerts.rh.alerts.length} ${alerts.rh.alerts.length === 1 ? "aviso de vencimento" : "avisos de vencimento"}`} />
      <Tabs value={tab} onValueChange={(t) => void navigate({ to: ".", search: { tab: t } })}>
        <TabsList className="mb-3 h-auto flex-wrap justify-start">
          <TabsTrigger value="avisos">Avisos de vencimento{alerts.rh.alerts.length > 0 ? ` (${alerts.rh.alerts.length})` : ""}</TabsTrigger>
          <TabsTrigger value="empresa">Documentos da empresa</TabsTrigger>
          <TabsTrigger value="funcionarios">Funcionários</TabsTrigger>
        </TabsList>
        <TabsContent value="avisos"><ExpiryPanel alerts={alerts.rh.alerts} loading={alerts.rh.loading} error={alerts.rh.error} /></TabsContent>
        <TabsContent value="empresa"><ArchiveDocs table="empresa_documentos" types={COMPANY_DOC_TYPES} filters={filters} onFilters={onFilters} /></TabsContent>
        <TabsContent value="funcionarios"><Employees filters={filters} onFilters={onFilters} /></TabsContent>
      </Tabs>
    </div>
  );
}
