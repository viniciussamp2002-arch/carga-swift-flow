import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { buildAlerts, supersededIds, todayISO, type ExpiryAlert, type ExpiryItem } from "@/lib/expiry";
import { COMPANY_DOC_TYPES, EMPLOYEE_DOC_TYPES, MAINT_TYPES, VEHICLE_DOC_TYPES, docKey, docShortLabel, docTypeLabel } from "@/lib/archive";

async function fleetItems(): Promise<ExpiryItem[]> {
  const [docs, man, drivers] = await Promise.all([
    supabase.from("frota_documentos").select("id,veiculo_id,tipo,titulo,validade,veiculos(placa)").not("validade", "is", null).order("validade", { ascending: false }).limit(1000),
    supabase.from("frota_manutencoes").select("id,veiculo_id,tipo,data,proxima_data,veiculos(placa)").order("data", { ascending: false }).order("created_at", { ascending: false }).limit(1000),
    supabase.from("motoristas").select("id,nome,validade_cnh").eq("ativo", true).not("validade_cnh", "is", null),
  ]);
  const failed = docs.error ?? man.error ?? drivers.error;
  if (failed) throw failed;
  const out: ExpiryItem[] = [];
  const rows = docs.data ?? [];
  const old = supersededIds(rows, (d) => docKey(d.veiculo_id, d.tipo, d.titulo));
  for (const d of rows) if (!old.has(d.id)) out.push({ id: d.id, area: "frota", origem: docShortLabel(VEHICLE_DOC_TYPES, d.tipo, d.titulo), dono: d.veiculos?.placa ?? "Veículo", validade: d.validade });
  // Only the latest service of each kind per vehicle schedules the next one.
  const seen = new Set<string>();
  for (const m of man.data ?? []) {
    const k = `${m.veiculo_id}|${m.tipo}`;
    if (seen.has(k)) continue;
    seen.add(k);
    if (m.proxima_data) out.push({ id: m.id, area: "frota", origem: `Próxima: ${docTypeLabel(MAINT_TYPES, m.tipo)}`, dono: m.veiculos?.placa ?? "Veículo", validade: m.proxima_data });
  }
  for (const d of drivers.data ?? []) out.push({ id: `cnh-${d.id}`, area: "frota", origem: "CNH do motorista", dono: d.nome, validade: d.validade_cnh });
  return out;
}

async function hrItems(): Promise<ExpiryItem[]> {
  const [company, staffDocs, staff] = await Promise.all([
    supabase.from("empresa_documentos").select("id,tipo,titulo,validade").not("validade", "is", null).order("validade", { ascending: false }).limit(1000),
    supabase.from("funcionario_documentos").select("id,funcionario_id,tipo,titulo,validade,funcionarios(nome,ativo)").not("validade", "is", null).order("validade", { ascending: false }).limit(1000),
    supabase.from("funcionarios").select("id,nome,cnh_validade,aso_validade,ferias_limite").eq("ativo", true).limit(1000),
  ]);
  const failed = company.error ?? staffDocs.error ?? staff.error;
  if (failed) throw failed;
  const out: ExpiryItem[] = [];
  const c = company.data ?? [];
  const oldC = supersededIds(c, (d) => docKey("empresa", d.tipo, d.titulo));
  for (const d of c) if (!oldC.has(d.id)) out.push({ id: d.id, area: "rh", origem: docShortLabel(COMPANY_DOC_TYPES, d.tipo, d.titulo), dono: "Empresa", validade: d.validade });
  const s = (staffDocs.data ?? []).filter((d) => d.funcionarios?.ativo !== false);
  const oldS = supersededIds(s, (d) => docKey(d.funcionario_id, d.tipo, d.titulo));
  for (const d of s) if (!oldS.has(d.id)) out.push({ id: d.id, area: "rh", origem: docShortLabel(EMPLOYEE_DOC_TYPES, d.tipo, d.titulo), dono: d.funcionarios?.nome ?? "Funcionário", validade: d.validade });
  for (const f of staff.data ?? []) {
    if (f.cnh_validade) out.push({ id: `cnh-${f.id}`, area: "rh", origem: "CNH", dono: f.nome, validade: f.cnh_validade });
    if (f.aso_validade) out.push({ id: `aso-${f.id}`, area: "rh", origem: "ASO (exame ocupacional)", dono: f.nome, validade: f.aso_validade });
    if (f.ferias_limite) out.push({ id: `ferias-${f.id}`, area: "rh", origem: "Prazo para conceder férias", dono: f.nome, validade: f.ferias_limite });
  }
  return out;
}

/** Validity alerts of each area, only for who may open that area. Query keys start with "frota"/"rh" so any save there refreshes them. */
export type AreaAlerts = { alerts: ExpiryAlert[]; loading: boolean; error: boolean };
export function useExpiryAlerts(): { frota: AreaAlerts; rh: AreaAlerts } {
  const { canWrite, isAdmin } = useAuth();
  const today = todayISO();
  const frota = useQuery({ queryKey: ["frota", "alertas"], queryFn: fleetItems, enabled: canWrite, staleTime: 60_000 });
  const rh = useQuery({ queryKey: ["rh", "alertas"], queryFn: hrItems, enabled: isAdmin, staleTime: 60_000 });
  // Each area reports its own state, so a failure in one never hides the other's alerts.
  return {
    frota: { alerts: buildAlerts(frota.data ?? [], today), loading: canWrite && frota.isLoading, error: frota.isError },
    rh: { alerts: buildAlerts(rh.data ?? [], today), loading: isAdmin && rh.isLoading, error: rh.isError },
  };
}
