import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { buildAlerts } from "./expiry";
import { fleetItems, hrItems } from "./expiry-items";
import { cityKey, loadCities } from "./planning";
import { fold, routeMemory, type HistoryLoad } from "./load-assistant";
import { addDays, teresinaNow, type Snapshot } from "./assistant";

type Db = SupabaseClient<Database>;
type Row = Record<string, unknown>;
const rows = (r: { data: unknown; error: { message: string } | null }, what: string): Row[] => {
  // A section the person cannot read, or that failed, comes back empty instead of breaking the whole answer.
  if (r.error) { console.error(`Assistente: leitura de ${what} falhou`, r.error.message); return []; }
  return (r.data ?? []) as Row[];
};
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
const num = (v: unknown) => Number(v ?? 0) || 0;
const one = (v: unknown): Row | null => (Array.isArray(v) ? ((v[0] as Row | undefined) ?? null) : ((v as Row | null) ?? null));
const day = (v: unknown) => (v ? String(v).slice(0, 10) : null);
const OPEN = ["separacao", "carregamento", "em_rota"] as const;

/** Start of the Teresina calendar day as an instant (Teresina is UTC-3 all year). */
const dayStart = (iso: string) => `${iso}T03:00:00Z`;

/**
 * Reads the company's current state with the caller's own access, so each person's assistant sees what that person sees.
 * `full` adds the history of past loads, used only when the AI answers (not for the alert badge).
 */
export async function readSnapshot(db: Db, userId: string, papeis: string[], full: boolean): Promise<Snapshot> {
  const { hoje, hora } = teresinaNow();
  const amanha = addDays(hoje, 1);
  const free: { cidade: string; peso: number; agendada: string | null }[] = [];
  let aguardandoAgendamento = 0;
  for (let from = 0; ; from += 1000) {
    const r = await db.from("notas_fiscais").select("id,cidade,uf,peso,agendamentos(agendado,data_agendada)").eq("status", "disponivel").eq("recebida", true)
      .is("carga_id", null).is("planejamento_id", null).is("romaneio_id", null).order("id").range(from, from + 999);
    const page = rows(r, "notas livres");
    for (const n of page) {
      const ag = [n["agendamentos"]].flat().filter(Boolean) as { agendado?: boolean | null; data_agendada?: string | null }[];
      const agendada = ag.find((a) => a.agendado && a.data_agendada)?.data_agendada ?? null;
      if (ag.length && !agendada) { aguardandoAgendamento += 1; continue; }
      free.push({ cidade: cityKey({ cidade: str(n["cidade"]), uf: str(n["uf"]) }), peso: num(n["peso"]), agendada });
    }
    if (page.length < 1000) break;
  }

  const [perfil, veic, cargas, planos, rom, agenda, recusas, ocor, ocorTotal, entradas, canhotos, fotos, entregasHoje, recebidasHoje, cobr, lemb, apr, ori, frota, rh] = await Promise.all([
    db.from("profiles").select("nome,email").eq("id", userId).maybeSingle(),
    db.from("veiculos").select("placa,tipo,modelo,capacidade_kg,situacao,motoristas:motorista_id(nome)").neq("situacao", "inativo").order("placa"),
    db.from("cargas").select("id,numero,status,placa,data_saida,mapa_layout,veiculos:veiculo_id(placa),motoristas:motorista_id(nome),notas_fiscais(id,cidade,uf,peso,status),carga_retornos(id)").eq("situacao", "ativa").in("status", [...OPEN]).order("numero", { ascending: false }).limit(200),
    db.from("planejamentos").select("id,numero,identificacao,sequencia,notas_fiscais(id,cidade,uf,peso)").eq("status", "ativo").order("created_at", { ascending: false }).limit(50),
    db.from("notas_fiscais").select("id", { count: "exact", head: true }).eq("status", "disponivel").eq("recebida", true).is("carga_id", null).is("planejamento_id", null).not("romaneio_id", "is", null),
    db.from("agendamentos").select("data_agendada,notas_fiscais!inner(numero,cliente,cidade,uf,status,recebida,cargas(numero,status))").eq("agendado", true).lte("data_agendada", amanha).gte("data_agendada", addDays(hoje, -60))
      .eq("notas_fiscais.recebida", true).in("notas_fiscais.status", ["disponivel", "separacao", "carregamento", "em_rota"]).order("data_agendada").limit(200),
    db.from("notas_fiscais").select("numero,cliente,cidade,uf,refatura").eq("status", "devolvida").or("refatura.is.null,refatura.eq.aguardando").order("updated_at", { ascending: false }).limit(100),
    db.from("ocorrencias").select("tipo,descricao,data_ocorrencia,notas_fiscais(numero)").in("status", ["aberta", "em_analise"]).is("excluida_em", null).order("data_ocorrencia", { ascending: false }).limit(15),
    db.from("ocorrencias").select("id", { count: "exact", head: true }).in("status", ["aberta", "em_analise"]).is("excluida_em", null),
    db.from("cargas_entrada").select("numero_transporte,fornecedor,transportadora,previsao_chegada").eq("situacao", "ativa").in("status", ["prevista", "em_transito"]).order("previsao_chegada").limit(40),
    db.from("comprovantes").select("id", { count: "exact", head: true }).in("status", ["pendente", "identificado", "nao_identificado"]).eq("triagem", "pendente"),
    db.from("recibo_descarga_fotos").select("id", { count: "exact", head: true }).is("recibo_id", null).eq("descartado", false),
    db.from("entregas").select("id", { count: "exact", head: true }).gte("created_at", dayStart(hoje)),
    db.from("notas_fiscais").select("id", { count: "exact", head: true }).gte("recebida_em", dayStart(hoje)),
    db.from("cobrancas").select("titulo,fornecedor_nome,valor_total,boleto_vencimento").eq("situacao", "enviada").order("boleto_vencimento", { nullsFirst: false }).limit(300),
    db.from("assistente_lembretes").select("id,texto,para_quando").eq("user_id", userId).is("concluido_em", null).order("para_quando", { nullsFirst: false }).limit(50),
    db.from("assistente_aprendizados").select("id,texto,created_by_nome").eq("ativo", true).order("created_at").limit(120),
    db.from("assistente_montagem_orientacoes").select("texto").maybeSingle(),
    fleetItems(db).catch((e: unknown) => { console.error("Assistente: prazos da frota", e); return []; }),
    hrItems(db).catch((e: unknown) => { console.error("Assistente: prazos do RH", e); return []; }),
  ]);

  const cities = new Map<string, { cidade: string; notas: number; peso: number; agendada: string | null }>();
  for (const n of free) {
    const c = cities.get(n.cidade) ?? { cidade: n.cidade, notas: 0, peso: 0, agendada: null };
    c.notas += 1; c.peso += n.peso;
    if (n.agendada && (!c.agendada || n.agendada < c.agendada)) c.agendada = n.agendada;
    cities.set(n.cidade, c);
  }
  const cidades = [...cities.values()].sort((a, b) => b.peso - a.peso);

  let memoria: Snapshot["memoria"] = null;
  if (full && cidades.length) {
    const hist = await db.from("cargas").select("numero,mapa_layout,placa,veiculos:veiculo_id(placa),notas_fiscais(id,cidade,uf,peso)").eq("situacao", "ativa").in("status", ["em_rota", "finalizada"]).order("numero", { ascending: false }).limit(300);
    const loads: HistoryLoad[] = rows(hist, "histórico das cargas").flatMap((c): HistoryLoad[] => {
      const ns = ((c["notas_fiscais"] as { id: string; cidade: string | null; uf: string | null; peso: number | null }[] | null) ?? []).map((x) => ({ ...x, numero: "" }));
      if (!ns.length) return [];
      return [{ numero: num(c["numero"]), placa: str(one(c["veiculos"])?.["placa"]) ?? str(c["placa"]), cidades: loadCities(ns, c["mapa_layout"]), peso: ns.reduce((s, x) => s + num(x.peso), 0) }];
    });
    memoria = routeMemory(loads, cidades.map((c) => c.cidade));
  }

  const p = perfil.data;
  const boletos = rows(cobr, "cobranças").map((c) => ({ titulo: str(c["titulo"]), fornecedor: str(c["fornecedor_nome"]), vencimento: day(c["boleto_vencimento"]), valor: num(c["valor_total"]) }));
  return {
    hoje, hora, papeis, nome: (p?.nome ?? "").trim() || (p?.email ?? "").split("@")[0] || "colega",
    veiculos: rows(veic, "veículos").map((v) => ({ placa: String(v["placa"] ?? ""), tipo: str(v["tipo"]), modelo: str(v["modelo"]), capacidade: num(v["capacidade_kg"]), situacao: String(v["situacao"] ?? ""), motorista: str(one(v["motoristas"])?.["nome"]) })),
    cargas: rows(cargas, "cargas").map((c) => {
      const ns = (c["notas_fiscais"] as { id: string; cidade: string | null; uf: string | null; peso: number | null; status: string }[] | null) ?? [];
      return {
        numero: num(c["numero"]), status: String(c["status"]), placa: str(one(c["veiculos"])?.["placa"]) ?? str(c["placa"]), motorista: str(one(c["motoristas"])?.["nome"]),
        saida: c["data_saida"] ? teresinaNow(new Date(String(c["data_saida"]))).hoje : null, cidades: loadCities(ns.map((x) => ({ ...x, numero: "" })), c["mapa_layout"]),
        notas: ns.length, entregues: ns.filter((x) => x.status === "entregue").length, retornos: ((c["carga_retornos"] as unknown[] | null) ?? []).length, peso: ns.reduce((s, x) => s + num(x.peso), 0),
      };
    }),
    planejamentos: rows(planos, "planejamentos").map((pl) => {
      const ns = (pl["notas_fiscais"] as { id: string; cidade: string | null; uf: string | null; peso: number | null }[] | null) ?? [];
      return { numero: String(pl["numero"] ?? ""), identificacao: str(pl["identificacao"]), notas: ns.length, peso: ns.reduce((s, x) => s + num(x.peso), 0), cidades: [...new Set(ns.map((x) => cityKey(x)))] };
    }),
    deposito: { notas: free.length, peso: free.reduce((s, x) => s + x.peso, 0), cidades, aguardandoAgendamento, romaneios: rom.count ?? 0 },
    agenda: rows(agenda, "agendamentos").flatMap((a) => {
      const nf = one(a["notas_fiscais"]); const data = day(a["data_agendada"]);
      if (!nf || !data) return [];
      const carga = one(nf["cargas"]);
      return [{ numero: String(nf["numero"] ?? ""), cliente: String(nf["cliente"] ?? ""), cidade: cityKey({ cidade: str(nf["cidade"]), uf: str(nf["uf"]) }), data, carga: carga ? num(carga["numero"]) : null, emRota: nf["status"] === "em_rota" }];
    }),
    recusas: rows(recusas, "recusas").map((r) => ({ numero: String(r["numero"] ?? ""), cliente: String(r["cliente"] ?? ""), cidade: cityKey({ cidade: str(r["cidade"]), uf: str(r["uf"]) }), aguardando: r["refatura"] === "aguardando" })),
    ocorrencias: {
      total: ocorTotal.count ?? 0,
      itens: rows(ocor, "ocorrências").map((o) => ({ tipo: String(o["tipo"] ?? "").replace(/_/g, " "), nota: str(one(o["notas_fiscais"])?.["numero"]), descricao: String(o["descricao"] ?? "").slice(0, 160), dias: Math.max(0, Math.round((Date.parse(hoje) - Date.parse(String(o["data_ocorrencia"] ?? hoje).slice(0, 10))) / 86_400_000)) })),
    },
    entradas: rows(entradas, "cargas de entrada").map((e) => ({ transporte: str(e["numero_transporte"]), fornecedor: str(e["fornecedor"]) ?? str(e["transportadora"]), previsao: day(e["previsao_chegada"]) })),
    pendencias: { canhotos: canhotos.count ?? 0, fotosRecibo: fotos.count ?? 0 },
    hojeFeito: { entregas: entregasHoje.count ?? 0, recebidas: recebidasHoje.count ?? 0 },
    cobrancas: { abertas: boletos.length, total: boletos.reduce((s, b) => s + b.valor, 0), boletos },
    validade: buildAlerts([...frota, ...rh], hoje),
    lembretes: rows(lemb, "lembretes").map((l) => ({ id: String(l["id"]), texto: String(l["texto"]), para_quando: day(l["para_quando"]) })),
    aprendizados: rows(apr, "aprendizados").map((a) => ({ id: String(a["id"]), texto: String(a["texto"]), autor: str(a["created_by_nome"]) })),
    orientacoes: ori.data?.texto ?? "", memoria,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOTE_STATUS: Record<string, string> = { disponivel: "no depósito", separacao: "em separação", carregamento: "em carregamento", em_rota: "em rota", entregue: "entregue", devolvida: "recusada pelo cliente", nao_entregue: "não entregue" };

/** Runs one consultation asked by the AI, always with the caller's own access. Returns plain data for the model. */
export async function runTool(db: Db, userId: string, name: string, args: Row): Promise<unknown> {
  const text = (k: string, max: number) => String(args[k] ?? "").trim().slice(0, max);
  if (name === "consultar_nota") {
    const numero = text("numero", 20).replace(/\D/g, "");
    if (!numero) return { erro: "Informe o número da nota." };
    const r = await db.from("notas_fiscais").select("numero,cliente,cidade,uf,fornecedor,peso,valor,volumes,status,recebida,refatura,data_emissao,previsao_entrega,cargas(numero,status),planejamentos(numero),agendamentos(agendado,data_agendada,solicitado)")
      .or(`numero.eq.${numero},numero.eq.${numero.replace(/^0+/, "") || "0"},numeros_agrupados.cs.{${numero}}`).order("created_at", { ascending: false }).limit(6);
    const found = rows(r, "nota");
    return found.length ? found.map((n) => ({ ...n, status: n["recebida"] === false ? "a caminho (carga de entrada)" : NOTE_STATUS[String(n["status"])] ?? n["status"] })) : { resultado: "Nenhuma nota com esse número." };
  }
  if (name === "consultar_carga") {
    const numero = Number(text("numero", 12).replace(/\D/g, ""));
    if (!numero) return { erro: "Informe o número da carga." };
    const r = await db.from("cargas").select("numero,status,situacao,placa,data_prevista_saida,data_saida,data_finalizacao,conferente,observacoes,veiculos:veiculo_id(placa,modelo),motoristas:motorista_id(nome),notas_fiscais(numero,cliente,cidade,uf,peso,status),carga_retornos(tipo,motivo,notas_fiscais(numero))").eq("numero", numero).limit(1);
    return rows(r, "carga")[0] ?? { resultado: "Nenhuma carga com esse número." };
  }
  if (name === "listar_notas_cidade") {
    const alvo = fold(text("cidade", 80)).split("/")[0] ?? "";
    if (!alvo) return { erro: "Informe a cidade." };
    const r = await db.from("notas_fiscais").select("numero,cliente,cidade,uf,fornecedor,peso,volumes,agendamentos(agendado,data_agendada)").eq("status", "disponivel").eq("recebida", true).is("carga_id", null).is("planejamento_id", null).is("romaneio_id", null).order("cliente").limit(2000);
    const hit = rows(r, "notas da cidade").filter((n) => fold(str(n["cidade"])).includes(alvo));
    return { total: hit.length, peso_kg: Math.round(hit.reduce((s, n) => s + num(n["peso"]), 0)), notas: hit.slice(0, 80) };
  }
  if (name === "criar_lembrete") {
    const texto = text("texto", 500); const data = text("data", 10);
    if (!texto) return { erro: "Diga o que lembrar." };
    const r = await db.from("assistente_lembretes").insert({ texto, para_quando: /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : null }).select("id,texto,para_quando").single();
    return r.error ? { erro: "Não foi possível guardar o lembrete." } : { guardado: r.data };
  }
  if (name === "concluir_lembrete") {
    const id = text("id", 40);
    if (!UUID.test(id)) return { erro: "Lembrete não encontrado." };
    const r = await db.from("assistente_lembretes").update({ concluido_em: new Date().toISOString() }).eq("id", id).eq("user_id", userId).select("id");
    return r.error || !r.data?.length ? { erro: "Lembrete não encontrado." } : { concluido: true };
  }
  if (name === "guardar_aprendizado") {
    const texto = text("texto", 600);
    if (!texto) return { erro: "Diga a regra." };
    const r = await db.from("assistente_aprendizados").insert({ texto }).select("id,texto").single();
    return r.error ? { erro: "Só o escritório (administrador ou operacional) pode ensinar regras à assistente." } : { guardado: r.data };
  }
  if (name === "esquecer_aprendizado") {
    const id = text("id", 40);
    if (!UUID.test(id)) return { erro: "Aprendizado não encontrado." };
    const r = await db.from("assistente_aprendizados").update({ ativo: false }).eq("id", id).select("id");
    return r.error || !r.data?.length ? { erro: "Não foi possível desativar: só o escritório pode, e o aprendizado precisa existir." } : { desativado: true };
  }
  if (name === "consultar_funcionarios") {
    const nome = text("nome", 60).replace(/[%,()]/g, "");
    let q = db.from("funcionarios").select("nome,cargo,setor,vinculo,admissao,salario,salario_tipo,beneficios,dia_pagamento,cnh_validade,aso_validade,ferias_limite").eq("ativo", true).order("nome").limit(200);
    if (nome && nome !== "null") q = q.ilike("nome", `%${nome}%`);
    const found = rows(await q, "funcionários");
    return found.length ? found : { resultado: "Sem dados: ou não há funcionário com esse nome, ou esta pessoa não é administradora (dados de RH são restritos)." };
  }
  return { erro: "Consulta desconhecida." };
}
