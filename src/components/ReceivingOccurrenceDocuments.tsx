import { useSupplierNames } from "@/hooks/useSupplierNames";
import { occurrenceDisplaySnapshot } from "@/lib/supplier-snapshots";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useOcorrencias } from "./Ocorrencias";
import { InboundOccurrenceItems } from "./InboundOccurrenceItems";
import { SignedReceivingDocuments, PdfViewer } from "./ReceivingSignedDocuments";
import { occurrencePdf } from "@/lib/occurrence-pdf";
import { receivingOccurrenceIds } from "@/lib/receiving-report-rules";
import type { OccurrenceSnapshot, OccurrenceReport } from "@/lib/receiving-reports";
import type { ReceivingLoad, ReceivingNote } from "@/lib/receiving-rules";
import type { Json } from "@/integrations/supabase/types";
import { fmtDateTime } from "@/lib/format";
import { OC_TIPO_LABEL } from "@/lib/occurrence-rules";
import { Printer, Eye } from "lucide-react";
import { toast } from "sonner";
export function ReceivingOccurrenceDocuments({
  load,
  notes,
  readOnly = false,
}: {
  load: ReceivingLoad & { veiculo_id?: string | null };
  notes: ReceivingNote[];
  readOnly?: boolean;
}) {
  const map = useOcorrencias();
  const supplierName = useSupplierNames();
  const { canReceive } = useAuth();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);
  const [supplement, setSupplement] = useState<Record<string, string>>({});
  const all = notes.flatMap((n) => map.get(n.id) || []);
  const issuers = new Map(all.map(o => [o.id, notes.find(n => n.id === o.nota_id)?.cnpj_emissor]));
  const ids = receivingOccurrenceIds(all, load.id);
  const rows = all.filter((o) => ids.includes(o.id));
  const reports = useQuery({
    queryKey: ["occurrence-reports", load.id],
    queryFn: async () => {
      const r = await supabase
        .from("relatorios_ocorrencias_recebimento")
        .select("*")
        .eq("carga_entrada_id", load.id)
        .order("created_at", { ascending: false });
      if (r.error) throw r.error;
      return r.data;
    },
  });
  const driver = useQuery({
    queryKey: ["receiving-driver-cpf", load.veiculo_id],
    queryFn: async () => {
      if (!load.veiculo_id) return null;
      const r = await supabase
        .from("veiculos")
        .select("motoristas(nome,cpf)")
        .eq("id", load.veiculo_id)
        .maybeSingle();
      if (r.error) throw r.error;
      const motorist = r.data?.motoristas;
      if (!motorist) return null;
      return motorist.nome.trim().toLowerCase() === load.motorista?.trim().toLowerCase()
        ? motorist.cpf
        : null;
    },
  });
  const missing = [
    !load.motorista && "motorista",
    !load.placa && "placa",
    !driver.data && "cpf",
    !load.data_chegada && "data",
    !load.recebido_por_nome && "conferente",
  ].filter((k): k is string => typeof k === "string");
  async function display(report: OccurrenceReport) {
    const blob = await occurrencePdf(
      occurrenceDisplaySnapshot(report.dados as unknown as OccurrenceSnapshot, supplierName, issuers),
      report.registrado_por_nome || "",
      report.created_at,
    );
    if (preview) URL.revokeObjectURL(preview.url);
    setPreview({
      url: URL.createObjectURL(blob),
      name: `ocorrencia-${load.numero_transporte}-${report.id.slice(0, 8)}.pdf`,
    });
  }
  const [draft, setDraft] = useState<string[] | null>(null);
  const [official, setOfficial] = useState<string | null>(null);
  async function printOnly(selected: string[]) {
    const v: Record<string, string> = {
      motorista: load.motorista || "",
      placa: load.placa || "",
      cpf: driver.data || "",
      data: load.data_chegada || "",
      conferente: load.recebido_por_nome || "",
    };
    for (const k of Object.keys(v)) if (!v[k]) v[k] = supplement[k] || "";
    const snapshot = {
      transporte: load.numero_transporte,
      transportadora: (load as { transportadora?: string | null }).transportadora || "",
      ...v,
      ocorrencia_ids: selected,
      ocorrencias: rows
        .filter((o) => selected.includes(o.id))
        .map((o) => {
          const n = notes.find((x) => x.id === o.nota_id) as
            | { numero?: string; fornecedor?: string | null }
            | undefined;
          const r = o as unknown as Record<string, unknown>;
          return {
            id: o.id,
            numero_nf: n?.numero || "",
            fornecedor: n?.fornecedor || "",
            produto_codigo: (r.produto_codigo as string | null) ?? null,
            produto_descricao: (r.produto_descricao as string | null) ?? null,
            quantidade: (r.quantidade as number | null) ?? null,
            unidade: (r.unidade as string | null) ?? null,
            tipo: o.tipo,
            descricao: (r.descricao as string) || "",
          };
        }),
    } as OccurrenceSnapshot;
    try {
      const blob = await occurrencePdf(occurrenceDisplaySnapshot(snapshot, supplierName, issuers), "", new Date().toISOString());
      if (preview) URL.revokeObjectURL(preview.url);
      setPreview({ url: URL.createObjectURL(blob), name: `ocorrencia-${load.numero_transporte}.pdf` });
      setDraft(selected);
      setOfficial(null);
    } catch {
      toast.error("Não foi possível gerar o PDF");
    }
  }
  async function emit(selected: string[]) {
    setBusy(true);
    try {
      const r = await supabase
        .from("relatorios_ocorrencias_recebimento")
        .insert({
          carga_entrada_id: load.id,
          dados: { ocorrencia_ids: selected, complementos: supplement } as NonNullable<Json>,
        })
        .select()
        .single();
      if (r.error) throw r.error;
      qc.invalidateQueries({ queryKey: ["occurrence-reports", load.id] });
      qc.invalidateQueries({ queryKey: ["receiving-reports"] });
      qc.invalidateQueries({ queryKey: ["receiving-history", load.id] });
      setOfficial(r.data.id);
      setDraft(null);
      toast.success("Ocorrência oficializada. Anexe a via assinada abaixo.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao oficializar ocorrência");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <InboundOccurrenceItems
        notes={notes}
        transporte={load.numero_transporte}
        readOnly={readOnly}
      />
      <section className="space-y-3 border-t pt-3">
        <h3 className="font-semibold">Documentos de ocorrências</h3>
        {canReceive && !readOnly && rows.length > 0 && (
          <>
            <div className="grid sm:grid-cols-3 gap-2">
              {missing.map((key) => (
                <label className="text-xs" key={key}>
                  {
                    (
                      {
                        motorista: "Motorista",
                        placa: "Placa",
                        cpf: "CPF do motorista",
                        data: "Data do recebimento",
                        conferente: "Conferente",
                      } as Record<string, string>
                    )[key]
                  }
                  <Input
                    aria-label={`Complementar ${key}`}
                    type={key === "data" ? "datetime-local" : "text"}
                    value={supplement[key] || ""}
                    onChange={(e) => setSupplement({ ...supplement, [key]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || driver.isPending}
              onClick={() => printOnly(ids)}
            >
              <Printer className="h-4 w-4" />
              Imprimir Ocorrências Consolidadas
            </Button>
            <div className="overflow-auto">
              <table className="table-erp">
                <thead>
                  <tr>
                    <th>NF</th>
                    <th>Produto</th>
                    <th>Motivo</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((o) => (
                    <tr key={o.id}>
                      <td>{notes.find((n) => n.id === o.nota_id)?.numero}</td>
                      <td>{o.produto_descricao || "—"}</td>
                      <td>{OC_TIPO_LABEL[o.tipo]}</td>
                      <td>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy || driver.isPending}
                          onClick={() => printOnly([o.id])}
                        >
                          <Printer className="h-4 w-4" />
                          Imprimir Ocorrência
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {draft && canReceive && !readOnly && (
          <div className="border rounded p-3 flex flex-wrap items-center gap-2 bg-muted/40">
            <span className="text-sm flex-1">
              Via impressa com {draft.length} ocorrência(s). Depois de assinada, oficialize para anexar.
            </span>
            <Button size="sm" disabled={busy} onClick={() => emit(draft)}>
              Oficializar e anexar via assinada
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              Cancelar
            </Button>
          </div>
        )}
        {!rows.length && (
          <p className="text-muted-foreground text-sm">
            Nenhuma ocorrência de recebimento nesta carga.
          </p>
        )}
        {reports.error && (
          <p role="alert" className="text-destructive-ink">
            Não foi possível consultar documentos.
          </p>
        )}
        {(reports.data || []).map((report) => (
          <section key={report.id} className={`border-y py-3 ${official === report.id ? "bg-accent/40" : ""}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs flex-1">
                {(report.dados as unknown as OccurrenceSnapshot).ocorrencia_ids.length}{" "}
                ocorrência(s) · {fmtDateTime(report.created_at)} · {report.registrado_por_nome}
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void display(report).catch(() => toast.error("Não foi possível abrir o PDF"));
                }}
              >
                <Eye className="h-4 w-4" />
                Visualizar / Imprimir
              </Button>
            </div>
            <SignedReceivingDocuments
              loadId={load.id}
              reportId={report.id}
              label="Ocorrência"
              readOnly={readOnly}
            />
          </section>
        ))}
      </section>
      {preview && (
        <PdfViewer
          preview={preview}
          onClose={() => {
            URL.revokeObjectURL(preview.url);
            setPreview(null);
          }}
        />
      )}
    </div>
  );
}
