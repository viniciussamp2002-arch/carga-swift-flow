import { expiryText, type ExpiryAlert } from "./expiry";
import type { RouteMemory } from "./load-assistant";

/** Name shown on the chat button and used by the assistant to introduce herself. */
export const ASSISTANT_NAME = "Assistente Transmerida";
export const OFFICE_ROLES = ["administrador", "operacional", "financeiro", "conferente", "consulta"] as const;
export const isOfficeRole = (roles: readonly string[]) => roles.some((r) => (OFFICE_ROLES as readonly string[]).includes(r));

export type SnapVehicle = { placa: string; tipo: string | null; modelo: string | null; capacidade: number; situacao: string; motorista: string | null };
export type SnapLoad = { numero: number; status: string; placa: string | null; motorista: string | null; saida: string | null; cidades: string[]; notas: number; entregues: number; retornos: number; peso: number };
export type SnapPlan = { numero: string; identificacao: string | null; notas: number; peso: number; cidades: string[] };
export type SnapCity = { cidade: string; notas: number; peso: number; agendada: string | null };
export type SnapSchedule = { numero: string; cliente: string; cidade: string; data: string; carga: number | null; emRota: boolean };
/** Only refusals the office marked "Aguardando refatura": a refusal with no such mark is closed. */
export type SnapRefusal = { numero: string; cliente: string; cidade: string };
export type SnapOccurrence = { tipo: string; nota: string | null; descricao: string; dias: number };
export type SnapInbound = { transporte: string | null; fornecedor: string | null; previsao: string | null };
export type SnapBoleto = { titulo: string | null; fornecedor: string | null; vencimento: string | null; valor: number };
export type SnapReminder = { id: string; texto: string; para_quando: string | null };
export type SnapLearning = { id: string; texto: string; autor: string | null };

/** Everything the assistant knows about the company right now. Each part holds only what the person asking may see. */
export type Snapshot = {
  hoje: string; hora: string; nome: string; papeis: string[];
  veiculos: SnapVehicle[]; cargas: SnapLoad[]; planejamentos: SnapPlan[];
  deposito: { notas: number; peso: number; cidades: SnapCity[]; aguardandoAgendamento: number; romaneios: number };
  agenda: SnapSchedule[]; recusas: SnapRefusal[];
  ocorrencias: { total: number; itens: SnapOccurrence[] };
  entradas: SnapInbound[];
  pendencias: { canhotos: number; fotosRecibo: number };
  hojeFeito: { entregas: number; recebidas: number };
  cobrancas: { abertas: number; total: number; boletos: SnapBoleto[] };
  validade: ExpiryAlert[]; lembretes: SnapReminder[]; aprendizados: SnapLearning[];
  orientacoes: string; memoria: RouteMemory | null;
};

/** The company works on Teresina time, wherever the server runs. */
export function teresinaNow(now: Date = new Date()): { hoje: string; hora: string } {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "00";
  return { hoje: `${g("year")}-${g("month")}-${g("day")}`, hora: `${g("hour")}:${g("minute")}` };
}

export function addDays(iso: string, days: number): string {
  const [y = 1970, m = 1, d = 1] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
const dayDiff = (a: string, b: string) => Math.round((Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / 86_400_000);

export function greeting(hora: string): string {
  const h = Number(hora.slice(0, 2));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

const key = (s: string | null | undefined) => (s ?? "").replace(/[^a-z0-9]/gi, "").toUpperCase();
const OPEN_LOAD: Record<string, string> = { separacao: "em separação", carregamento: "em carregamento", em_rota: "em rota" };

/** A vehicle is free when it is not in maintenance and no open load (separation, loading or on the road) uses its plate. */
export function vehicleBoard(vehicles: SnapVehicle[], loads: SnapLoad[]): { livres: SnapVehicle[]; ocupados: { v: SnapVehicle; carga: SnapLoad }[]; manutencao: SnapVehicle[] } {
  const busy = new Map<string, SnapLoad>();
  for (const l of loads) if (l.placa && OPEN_LOAD[l.status] && !busy.has(key(l.placa))) busy.set(key(l.placa), l);
  const livres: SnapVehicle[] = [], ocupados: { v: SnapVehicle; carga: SnapLoad }[] = [], manutencao: SnapVehicle[] = [];
  for (const v of vehicles) {
    if (v.situacao === "inativo") continue;
    const carga = busy.get(key(v.placa));
    if (carga) ocupados.push({ v, carga });
    else if (v.situacao === "manutencao") manutencao.push(v);
    else livres.push(v);
  }
  return { livres, ocupados, manutencao };
}

/** Screens an alert can open. */
export type AlertRoute = "/agendamentos" | "/frota" | "/rh" | "/financeiro" | "/notas-devolucao" | "/ocorrencias" | "/entregas" | "/recibos-descarga" | "/cargas-previstas";
export type CompanyAlert = { nivel: "urgente" | "atencao"; texto: string; to?: AlertRoute };
const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
export const LONG_ROUTE_DAYS = 5;

/** What deserves a warning right now, urgent first. Facts only, computed by the system: the AI never decides what is an alert. */
export function companyAlerts(s: Snapshot): CompanyAlert[] {
  const out: CompanyAlert[] = [];
  const amanha = addDays(s.hoje, 1);
  for (const l of s.lembretes) if (l.para_quando && l.para_quando <= s.hoje) out.push({ nivel: "urgente", texto: `Lembrete${l.para_quando < s.hoje ? " atrasado" : " de hoje"}: ${l.texto}` });
  const vencidas = s.agenda.filter((a) => a.data < s.hoje);
  if (vencidas.length) out.push({ nivel: "urgente", texto: `${n(vencidas.length, "entrega agendada está", "entregas agendadas estão")} com a data vencida e sem baixa`, to: "/agendamentos" });
  const hojeSem = s.agenda.filter((a) => a.data === s.hoje && !a.emRota);
  if (hojeSem.length) out.push({ nivel: "urgente", texto: `${n(hojeSem.length, "entrega agendada para hoje ainda não saiu", "entregas agendadas para hoje ainda não saíram")} em carga`, to: "/agendamentos" });
  const docsVencidos = s.validade.filter((v) => v.stage === "vencido");
  if (docsVencidos.length) out.push({ nivel: "urgente", texto: `${n(docsVencidos.length, "documento vencido", "documentos vencidos")}: ${docsVencidos.slice(0, 3).map((v) => `${v.origem} (${v.dono})`).join(", ")}${docsVencidos.length > 3 ? "…" : ""}`, to: docsVencidos[0]?.area === "rh" ? "/rh" : "/frota" });
  const boletosVencidos = s.cobrancas.boletos.filter((b) => b.vencimento && b.vencimento < s.hoje);
  if (boletosVencidos.length) out.push({ nivel: "urgente", texto: `${n(boletosVencidos.length, "boleto enviado está vencido", "boletos enviados estão vencidos")} e sem recebimento`, to: "/financeiro" });

  const amanhaSem = s.agenda.filter((a) => a.data === amanha && a.carga === null);
  if (amanhaSem.length) out.push({ nivel: "atencao", texto: `${n(amanhaSem.length, "entrega agendada para amanhã ainda está", "entregas agendadas para amanhã ainda estão")} sem carga`, to: "/agendamentos" });
  const docsCriticos = s.validade.filter((v) => v.stage === "critico");
  if (docsCriticos.length) out.push({ nivel: "atencao", texto: `${n(docsCriticos.length, "documento vence", "documentos vencem")} em até 15 dias`, to: docsCriticos[0]?.area === "rh" ? "/rh" : "/frota" });
  const aguardando = s.recusas.length;
  if (aguardando) out.push({ nivel: "atencao", texto: `${n(aguardando, "nota recusada espera", "notas recusadas esperam")} refatura`, to: "/notas-devolucao" });
  if (s.ocorrencias.total) out.push({ nivel: "atencao", texto: `${n(s.ocorrencias.total, "ocorrência aberta", "ocorrências abertas")}`, to: "/ocorrencias" });
  const longas = s.cargas.filter((l) => l.status === "em_rota" && l.saida && dayDiff(s.hoje, l.saida) > LONG_ROUTE_DAYS);
  if (longas.length) out.push({ nivel: "atencao", texto: `${n(longas.length, "carga está", "cargas estão")} em rota há mais de ${LONG_ROUTE_DAYS} dias: ${longas.slice(0, 4).map((l) => `#${l.numero}`).join(", ")}`, to: "/entregas" });
  if (s.pendencias.canhotos) out.push({ nivel: "atencao", texto: `${n(s.pendencias.canhotos, "foto enviada espera", "fotos enviadas esperam")} conferência do escritório`, to: "/entregas" });
  if (s.pendencias.fotosRecibo) out.push({ nivel: "atencao", texto: `${n(s.pendencias.fotosRecibo, "foto de recibo de descarga espera", "fotos de recibo de descarga esperam")} a nota e o valor`, to: "/recibos-descarga" });
  const boletosPerto = s.cobrancas.boletos.filter((b) => b.vencimento && b.vencimento >= s.hoje && b.vencimento <= addDays(s.hoje, 3));
  if (boletosPerto.length) out.push({ nivel: "atencao", texto: `${n(boletosPerto.length, "boleto enviado vence", "boletos enviados vencem")} nos próximos 3 dias`, to: "/financeiro" });
  const chegando = s.entradas.filter((e) => e.previsao && e.previsao <= s.hoje);
  if (chegando.length) out.push({ nivel: "atencao", texto: `${n(chegando.length, "carga de entrada tem", "cargas de entrada têm")} chegada prevista até hoje`, to: "/cargas-previstas" });
  return out;
}

const kg = (v: number) => `${Math.round(v).toLocaleString("pt-BR")} kg`;
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "sem data");
const list = (rows: string[], empty: string) => (rows.length ? rows : [`- ${empty}`]);

/** The company's current state as plain text for the model. Sections the person cannot see come out empty. */
export function snapshotText(s: Snapshot): string {
  const b = vehicleBoard(s.veiculos, s.cargas);
  const car = (v: SnapVehicle) => `${v.placa}${v.tipo || v.modelo ? ` (${[v.tipo, v.modelo].filter(Boolean).join(" ")})` : ""}${v.capacidade > 0 ? `, leva ${kg(v.capacidade)}` : ", capacidade não cadastrada"}${v.motorista ? `, motorista ${v.motorista}` : ""}`;
  const alerts = companyAlerts(s);
  const mem = s.memoria;
  return [
    `AGORA: ${br(s.hoje)}/${s.hoje.slice(0, 4)}, ${s.hora} (horário de Teresina). Quem fala com você: ${s.nome} (${s.papeis.join(", ") || "sem perfil"}).`,
    "", "AVISOS CALCULADOS PELO SISTEMA:", ...list(alerts.map((a) => `- [${a.nivel === "urgente" ? "URGENTE" : "atenção"}] ${a.texto}`), "nenhum aviso agora"),
    "", `CARROS LIVRES NO PÁTIO (${b.livres.length}):`, ...list(b.livres.map((v) => `- ${car(v)}`), "nenhum carro livre"),
    `CARROS OCUPADOS (${b.ocupados.length}):`, ...list(b.ocupados.map(({ v, carga }) => `- ${v.placa}: carga #${carga.numero} ${OPEN_LOAD[carga.status] ?? carga.status}`), "nenhum"),
    ...(b.manutencao.length ? [`CARROS EM MANUTENÇÃO: ${b.manutencao.map((v) => v.placa).join(", ")}`] : []),
    "", `CARGAS ABERTAS (${s.cargas.length}) — número | situação | carro | motorista | saída | entregues/notas | voltaram | peso | cidades:`,
    ...list(s.cargas.map((l) => `- #${l.numero} | ${OPEN_LOAD[l.status] ?? l.status} | ${l.placa ?? "sem carro"} | ${l.motorista ?? "sem motorista"} | ${l.saida ? br(l.saida) : l.status === "em_rota" ? "saída sem data" : "não saiu"} | ${l.entregues}/${l.notas} | ${l.retornos} | ${kg(l.peso)} | ${l.cidades.join(", ") || "—"}`), "nenhuma carga aberta"),
    "", `PLANEJAMENTOS EM ABERTO (${s.planejamentos.length}):`, ...list(s.planejamentos.map((p) => `- ${p.numero}${p.identificacao ? ` (${p.identificacao})` : ""}: ${p.notas} notas, ${kg(p.peso)}, ${p.cidades.join(", ") || "sem cidades"}`), "nenhum"),
    "", `DEPÓSITO — NOTAS LIVRES PARA MONTAR CARGA: ${s.deposito.notas} notas, ${kg(s.deposito.peso)}. Fora dessa conta: ${s.deposito.aguardandoAgendamento} esperando o cliente confirmar a data e ${s.deposito.romaneios} em romaneio do Rancheiro.`,
    "Por cidade (cidade | notas | peso | agendamento mais próximo):", ...list(s.deposito.cidades.map((c) => `- ${c.cidade} | ${c.notas} | ${kg(c.peso)} | ${c.agendada ? br(c.agendada) : "sem agendamento"}`), "nenhuma nota livre"),
    "", "ENTREGAS AGENDADAS ATÉ AMANHÃ AINDA SEM BAIXA (data | NF | cliente | cidade | carga):",
    ...list(s.agenda.map((a) => `- ${br(a.data)} | NF ${a.numero} | ${a.cliente} | ${a.cidade} | ${a.carga === null ? "sem carga" : `carga #${a.carga}${a.emRota ? " em rota" : ""}`}`), "nenhuma"),
    "", `NOTAS RECUSADAS AGUARDANDO REFATURA (${s.recusas.length}):`, ...list(s.recusas.slice(0, 15).map((r) => `- NF ${r.numero} | ${r.cliente} | ${r.cidade}`), "nenhuma"),
    "", `OCORRÊNCIAS ABERTAS (${s.ocorrencias.total}):`, ...list(s.ocorrencias.itens.map((o) => `- ${o.tipo}${o.nota ? ` | NF ${o.nota}` : ""} | há ${o.dias} dia(s) | ${o.descricao}`), "nenhuma"),
    "", `CARGAS DE ENTRADA A CAMINHO (${s.entradas.length}):`, ...list(s.entradas.map((e) => `- transporte ${e.transporte ?? "s/n"} | ${e.fornecedor ?? "fornecedor não informado"} | previsão ${br(e.previsao)}`), "nenhuma"),
    "", `MOVIMENTO DE HOJE: ${s.hojeFeito.entregas} baixa(s) de entrega registradas, ${s.hojeFeito.recebidas} nota(s) recebidas no depósito, ${s.cargas.filter((l) => l.saida === s.hoje).length} carga(s) saíram.`,
    `ESPERANDO O ESCRITÓRIO: ${s.pendencias.canhotos} foto(s) para conferir, ${s.pendencias.fotosRecibo} foto(s) de recibo de descarga sem nota.`,
    "", `COBRANÇAS ENVIADAS E AINDA NÃO RECEBIDAS: ${s.cobrancas.abertas}, somando ${brl(s.cobrancas.total)}.`,
    ...s.cobrancas.boletos.slice(0, 12).map((c) => `- ${c.fornecedor ?? "fornecedor"}${c.titulo ? ` | ${c.titulo}` : ""} | ${brl(c.valor)} | vence ${br(c.vencimento)}`),
    "", `DOCUMENTOS E PRAZOS COM AVISO (${s.validade.length}):`, ...list(s.validade.slice(0, 25).map((v) => `- ${v.origem} | ${v.dono} | ${expiryText(v.validade, s.hoje)}`), "tudo em dia ou sem acesso a essa área"),
    "", "LEMBRETES DESTA PESSOA EM ABERTO (id | para quando | texto):", ...list(s.lembretes.map((l) => `- ${l.id} | ${l.para_quando ? br(l.para_quando) + "/" + l.para_quando.slice(0, 4) : "sem data"} | ${l.texto}`), "nenhum"),
    "", "O QUE A EQUIPE JÁ ENSINOU SOBRE O JEITO DE TRABALHAR (id | quem ensinou | texto):", ...list(s.aprendizados.map((a) => `- ${a.id} | ${a.autor ?? "escritório"} | ${a.texto}`), "nada ainda"),
    "", "ORIENTAÇÕES FIXAS DA MONTAGEM DE CARGAS:", s.orientacoes.trim() || "(nenhuma)",
    ...(mem ? [
      "", "O QUE AS CARGAS QUE JÁ SAÍRAM ENSINAM (cidades com nota livre hoje):",
      ...list(mem.cidades.filter((c) => c.cargas).map((c) => `- ${c.cidade}: saiu em ${c.cargas} carga(s), ${c.sozinha} sozinha${c.junto.length ? `; junto com ${c.junto.slice(0, 6).map((j) => `${j.cidade} (${j.vezes}x)`).join(", ")}` : ""}`), "sem histórico para essas cidades"),
      "ROTAS MAIS REPETIDAS (ordem de entrega, vezes, peso médio):", ...list(mem.rotas.slice(0, 20).map((r) => `- ${r.cidades.join(" → ")} (${r.vezes}x, ${kg(r.peso)})`), "nenhuma rota com mais de uma cidade"),
      "CARROS NO HISTÓRICO (cargas feitas, maior peso já levado):", ...list(mem.carros.slice(0, 25).map((c) => `- ${c.placa}: ${c.cargas} carga(s), maior com ${kg(c.maiorPeso)}`), "sem histórico"),
    ] : []),
  ].join("\n");
}

export function instructions(): string {
  return [
    `Você é a ${ASSISTANT_NAME}, assistente da Transmerida Operador Logístico, transportadora com depósito em Teresina/PI. Você conversa com a equipe do escritório como uma gerente experiente que acompanha tudo: direta, prática e parceira.`,
    "Você recebe abaixo a situação real da empresa neste instante, lida do sistema. Responda só com base nela e nas consultas que fizer; nunca invente número, nota, placa, cliente, valor ou data. Se algo não estiver nos dados, diga que não tem essa informação e onde a pessoa encontra no sistema.",
    "Dê sua opinião quando ajudar: aponte risco, o que faria primeiro e por quê, sempre apoiada nos dados e no histórico das cargas (cidades que costumam ir juntas, peso que cada carro já levou). Deixe claro quando é opinião e quando é fato.",
    "Você não altera nada da operação: não monta carga, não dá baixa, não muda nota nem cobrança. Para isso, diga em qual tela a pessoa faz (por exemplo Montagem de Cargas › Assistente de montagem, Baixa de Canhotos, Agendamentos, Financeiro). As únicas coisas que você grava são lembretes da própria pessoa e aprendizados sobre o jeito de trabalhar.",
    "Lembretes: quando pedirem para lembrar de algo, use criar_lembrete (converta \"amanhã\", \"sexta\" etc. em data a partir da data de hoje) e confirme em uma frase. Quando disserem que já fizeram, use concluir_lembrete.",
    "Aprendizados: quando alguém explicar uma regra permanente do trabalho (\"Picos nunca vai com Parnaíba\", \"o cliente X só recebe de manhã\"), guarde com guardar_aprendizado em uma frase clara e avise que guardou. Não guarde pedido de um dia só nem dado que já está no sistema.",
    "Use consultar_nota, consultar_carga e listar_notas_cidade quando perguntarem de uma nota, carga ou cidade específica; não chute a partir do resumo. Salários e dados de funcionários só com consultar_funcionarios, que devolve dados apenas para administradores; se vier vazio, diga que essa informação é restrita à administração.",
    "Estilo: português do Brasil, simples, sem termos técnicos de informática. Respostas curtas; use lista quando houver vários itens e negrito para o que é urgente. Pesos em kg ou toneladas com vírgula decimal, valores em reais, datas em dd/mm.",
    "Quando o pedido for a abertura do dia, cumprimente pelo primeiro nome conforme a hora e faça um raio-x em poucas linhas: o que é urgente, carros livres no pátio, o que está no depósito para sair (principais cidades e peso), agendamentos de hoje e amanhã, cargas na rua e pendências. Termine com uma sugestão do que atacar primeiro.",
  ].join("\n");
}

export type ToolDef = { type: "function"; name: string; description: string; strict: true; parameters: { type: "object"; properties: Record<string, { type: string | string[]; description: string }>; required: string[]; additionalProperties: false } };
const tool = (name: string, description: string, properties: ToolDef["parameters"]["properties"]): ToolDef =>
  ({ type: "function", name, description, strict: true, parameters: { type: "object", properties, required: Object.keys(properties), additionalProperties: false } });

export const TOOLS: ToolDef[] = [
  tool("consultar_nota", "Procura notas fiscais pelo número e devolve cliente, cidade, fornecedor, peso, valor, situação, carga, planejamento, agendamento e recusa.", { numero: { type: "string", description: "Número da nota fiscal, só os dígitos" } }),
  tool("consultar_carga", "Detalha uma carga de saída pelo número: motorista, carro, situação e cada nota com sua situação.", { numero: { type: "string", description: "Número da carga" } }),
  tool("listar_notas_cidade", "Lista as notas livres no depósito de uma cidade, com cliente, fornecedor, peso e agendamento.", { cidade: { type: "string", description: "Nome da cidade, como aparece no resumo" } }),
  tool("criar_lembrete", "Guarda um lembrete para a pessoa que está conversando.", { texto: { type: "string", description: "O que lembrar, em uma frase" }, data: { type: ["string", "null"], description: "Data do lembrete em AAAA-MM-DD, ou null se não houver data" } }),
  tool("concluir_lembrete", "Marca um lembrete da pessoa como feito.", { id: { type: "string", description: "id do lembrete, como aparece na lista" } }),
  tool("guardar_aprendizado", "Guarda uma regra permanente do jeito de trabalhar da empresa, ensinada por quem está conversando.", { texto: { type: "string", description: "A regra em uma frase clara" } }),
  tool("esquecer_aprendizado", "Desativa um aprendizado que a equipe disse que não vale mais.", { id: { type: "string", description: "id do aprendizado, como aparece na lista" } }),
  tool("consultar_funcionarios", "Lista funcionários ativos com cargo, setor, admissão e salário. Só administradores recebem dados.", { nome: { type: ["string", "null"], description: "Parte do nome para filtrar, ou null para todos" } }),
];
