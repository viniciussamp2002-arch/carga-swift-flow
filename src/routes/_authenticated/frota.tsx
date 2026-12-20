import { createFileRoute, Link } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";
import { PageHeader } from "@/components/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useExpiryAlerts } from "@/hooks/useExpiryAlerts";
import { ExpiryPanel } from "@/components/archive/Expiry";
import { ArchiveDocs } from "@/components/archive/ArchiveDocs";
import { FleetMaintenance, FleetOverview, FleetTires, useFleetVehicles, vehicleOptions } from "@/components/archive/Fleet";
import { VEHICLE_DOC_TYPES } from "@/lib/archive";
import type { ListFilters } from "@/components/archive/fields";

const TABS = ["avisos", "veiculos", "documentos", "pneus", "manutencoes"] as const;
type Search = { tab?: string; q?: string; sit?: string; dono?: string };
const text = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const clean = (s: { tab: string | undefined; q: string | undefined; sit: string | undefined; dono: string | undefined }): Search => ({
  ...(s.tab ? { tab: s.tab } : {}), ...(s.q ? { q: s.q } : {}), ...(s.sit ? { sit: s.sit } : {}), ...(s.dono ? { dono: s.dono } : {}),
});

export const Route = createFileRoute("/_authenticated/frota")({
  head: () => pageHead("Controle de Frota", "Documentos, pneus, manutenções e compras de cada veículo, com avisos de vencimento."),
  validateSearch: (s: Record<string, unknown>): Search => clean({ tab: text(s["tab"]), q: text(s["q"]), sit: text(s["sit"]), dono: text(s["dono"]) }),
  component: FrotaPage,
});

function FrotaPage() {
  const { canWrite } = useAuth();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const tab = TABS.find((t) => t === search.tab) ?? "avisos";
  const filters: ListFilters = { q: search.q ?? "", sit: search.sit ?? "", dono: search.dono ?? "" };
  const onFilters = (p: Partial<ListFilters>) => void navigate({ to: ".", replace: true, search: (prev) => clean({ tab: prev.tab, q: "q" in p ? p.q : prev.q, sit: "sit" in p ? p.sit : prev.sit, dono: "dono" in p ? p.dono : prev.dono }) });
  const { data: vehicles = [] } = useFleetVehicles();
  const alerts = useExpiryAlerts();

  if (!canWrite) return <div className="rounded-md border bg-card p-6 text-sm text-muted-foreground">Seu perfil não tem acesso ao Controle de Frota.</div>;
  return (
    <div>
      <PageHeader title="Controle de Frota" subtitle={`${vehicles.length} ${vehicles.length === 1 ? "veículo" : "veículos"} · ${alerts.frota.alerts.length} ${alerts.frota.alerts.length === 1 ? "aviso de vencimento" : "avisos de vencimento"}`}
        actions={<Button asChild size="sm" variant="outline"><Link to="/veiculos">Cadastro de veículos</Link></Button>} />
      <Tabs value={tab} onValueChange={(t) => void navigate({ to: ".", search: { tab: t } })}>
        <TabsList className="mb-3 h-auto flex-wrap justify-start">
          <TabsTrigger value="avisos">Avisos de vencimento{alerts.frota.alerts.length > 0 ? ` (${alerts.frota.alerts.length})` : ""}</TabsTrigger>
          <TabsTrigger value="veiculos">Por veículo</TabsTrigger>
          <TabsTrigger value="documentos">Documentos</TabsTrigger>
          <TabsTrigger value="pneus">Pneus</TabsTrigger>
          <TabsTrigger value="manutencoes">Manutenções e compras</TabsTrigger>
        </TabsList>
        <TabsContent value="avisos"><ExpiryPanel alerts={alerts.frota.alerts} loading={alerts.frota.loading} error={alerts.frota.error} /></TabsContent>
        <TabsContent value="veiculos"><FleetOverview vehicles={vehicles} /></TabsContent>
        <TabsContent value="documentos"><ArchiveDocs table="frota_documentos" types={VEHICLE_DOC_TYPES} filters={filters} onFilters={onFilters} owner={{ column: "veiculo_id", label: "Veículo", options: vehicleOptions(vehicles) }} /></TabsContent>
        <TabsContent value="pneus"><FleetTires vehicles={vehicles} filters={filters} onFilters={onFilters} /></TabsContent>
        <TabsContent value="manutencoes"><FleetMaintenance vehicles={vehicles} filters={filters} onFilters={onFilters} /></TabsContent>
      </Tabs>
    </div>
  );
}
