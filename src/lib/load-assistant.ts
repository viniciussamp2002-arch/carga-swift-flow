/**
 * Load-assembly assistant: pure helpers shared by the server function and the screen.
 * The AI only decides which cities ride in which vehicle and in what order; weights, capacity and the
 * note-by-note distribution are always computed here, so a suggestion can never invent a note or exceed a truck.
 */
import { cityKey, nextPlanNumber } from "./planning";
import { clientGroupKey } from "./client-display";

export type AssistNote = {
  id: string; numero: string; cliente: string | null; cnpj_destinatario: string | null; fornecedor: string | null; cnpj_emissor: string | null;
  cidade: string | null; uf: string | null; peso: number; volumes: number; agendada: string | null;
};
export type AssistVehicle = { placa: string; capacidade: number };
/** One load that really left: cities in delivery order, total weight and the vehicle that took it. */
export type HistoryLoad = { numero: number; placa: string | null; cidades: string[]; peso: number };
export type CityBlock = { cidade: string; notas: number; clientes: number; peso: number; maior: number; agendada: string | null };
export type AiLoad = { placa: string; cidades: string[]; motivo: string };
export type AiPlan = { cargas: AiLoad[]; fora: { cidade: string; motivo: string }[]; resumo: string };
export type LeftReason = "sem_carro" | "sem_espaco" | "acima_capacidade";
/** `carro`: note id → plate. `ordem`: plate → cities in delivery order. `fora`: why an unassigned note stayed out. */
export type Assignment = { carro: Record<string, string>; ordem: Record<string, string[]>; fora: Record<string, LeftReason> };
export type RouteMemory = {
  cidades: { cidade: string; cargas: number; sozinha: number; junto: { cidade: string; vezes: number }[] }[];
  rotas: { cidades: string[]; vezes: number; peso: number }[];
  carros: { placa: string; cargas: number; maiorPeso: number }[];
};

export const LEFT_REASON_LABEL: Record<LeftReason, string> = {
  sem_carro: "A assistente não colocou esta cidade em nenhum carro",
  sem_espaco: "Não coube no peso do carro",
  acima_capacidade: "Nota mais pesada que a capacidade dos carros informados",
};

const uniq = <T,>(a: T[]) => [...new Set(a)];
/** Accent-, case- and spacing-insensitive key, so "São Luís" in an old load matches "SAO LUIS" today. */
export const fold = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").replace(/\s*\/\s*/g, "/").trim();
const earliest = (a: string | null, b: string | null) => (!a ? b : !b ? a : a < b ? a : b);

/** Available notes summarised per city, heaviest city first. */
export function cityBlocks(notes: AssistNote[]): CityBlock[] {
  return uniq(notes.map(cityKey)).map((cidade) => {
    const ns = notes.filter((n) => cityKey(n) === cidade);
    return {
      cidade, notas: ns.length, clientes: uniq(ns.map(clientGroupKey)).length,
      peso: ns.reduce((s, n) => s + n.peso, 0), maior: Math.max(0, ...ns.map((n) => n.peso)),
      agendada: ns.reduce<string | null>((d, n) => earliest(d, n.agendada), null),
    };
  }).sort((a, b) => b.peso - a.peso || a.cidade.localeCompare(b.cidade, "pt-BR"));
}

/** What the past loads teach about today's cities: how often each one left, with which neighbours, and the routes already driven. */
export function routeMemory(loads: HistoryLoad[], cities: string[]): RouteMemory {
  const today = new Map(cities.map((c) => [fold(c), c]));
  const trips = loads.map((l) => ({ ...l, keys: uniq(l.cidades.map(fold).filter(Boolean)) })).filter((l) => l.keys.length);
  const cidades = cities.map((cidade) => {
    const k = fold(cidade);
    const mine = trips.filter((l) => l.keys.includes(k));
    const count = new Map<string, number>();
    for (const l of mine) for (const o of l.keys) if (o !== k) count.set(o, (count.get(o) ?? 0) + 1);
    const junto = [...count].map(([o, vezes]) => ({ cidade: today.get(o) ?? o, vezes })).sort((a, b) => b.vezes - a.vezes || a.cidade.localeCompare(b.cidade)).slice(0, 8);
    return { cidade, cargas: mine.length, sozinha: mine.filter((l) => l.keys.length === 1).length, junto };
  });
  const routes = new Map<string, { cidades: string[]; vezes: number; soma: number }>();
  for (const l of trips) {
    if (l.keys.length < 2 || !l.keys.some((k) => today.has(k))) continue;
    const sig = l.keys.join(">");
    const r = routes.get(sig) ?? { cidades: l.keys.map((k) => today.get(k) ?? k), vezes: 0, soma: 0 };
    r.vezes += 1; r.soma += l.peso; routes.set(sig, r);
  }
  const rotas = [...routes.values()].map((r) => ({ cidades: r.cidades, vezes: r.vezes, peso: Math.round(r.soma / r.vezes) })).sort((a, b) => b.vezes - a.vezes).slice(0, 40);
  const cars = new Map<string, { placa: string; cargas: number; maiorPeso: number }>();
  for (const l of loads) {
    if (!l.placa) continue;
    const c = cars.get(fold(l.placa)) ?? { placa: l.placa, cargas: 0, maiorPeso: 0 };
    c.cargas += 1; c.maiorPeso = Math.max(c.maiorPeso, Math.round(l.peso)); cars.set(fold(l.placa), c);
  }
  return { cidades, rotas, carros: [...cars.values()] };
}

/** Keeps only plates and cities that really exist today; anything the AI invented or repeated is dropped. */
export function sanitizePlan(raw: unknown, vehicles: AssistVehicle[], cities: string[]): AiPlan {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const plate = new Map(vehicles.map((v) => [fold(v.placa).replace(/[^A-Z0-9]/g, ""), v.placa]));
  const city = new Map(cities.map((c) => [fold(c), c]));
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const cityOf = (v: unknown) => city.get(fold(text(v, 120)));
  const cargas: AiLoad[] = [];
  for (const item of Array.isArray(r["cargas"]) ? r["cargas"] : []) {
    const o = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const placa = plate.get(fold(text(o["placa"], 20)).replace(/[^A-Z0-9]/g, ""));
    if (!placa) continue;
    const cidades = uniq((Array.isArray(o["cidades"]) ? o["cidades"] : []).flatMap((c): string[] => { const k = cityOf(c); return k ? [k] : []; }));
    const prev = cargas.find((c) => c.placa === placa);
    if (prev) prev.cidades = uniq([...prev.cidades, ...cidades]);
    else cargas.push({ placa, cidades, motivo: text(o["motivo"], 400) });
  }
  const fora = (Array.isArray(r["fora"]) ? r["fora"] : []).flatMap((item): { cidade: string; motivo: string }[] => {
    const o = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const cidade = cityOf(o["cidade"]);
    return cidade ? [{ cidade, motivo: text(o["motivo"], 300) }] : [];
  });
  return { cargas, fora, resumo: text(r["resumo"], 800) };
}

/**
 * Turns the city plan into a note-by-note distribution. Each note goes to at most one vehicle, a vehicle never
 * passes its capacity, scheduled deliveries board first and a client's notes stay together whenever they fit.
 */
export function assemble(plan: AiPlan, notes: AssistNote[], vehicles: AssistVehicle[]): Assignment {
  const carro: Record<string, string> = {}; const ordem: Record<string, string[]> = {}; const fora: Record<string, LeftReason> = {};
  const rest = new Map(vehicles.map((v) => [v.placa, Math.max(0, v.capacidade)]));
  for (const v of vehicles) ordem[v.placa] = [];
  const first = (a: AssistNote, b: AssistNote) => (a.agendada ?? "9999").localeCompare(b.agendada ?? "9999") || b.peso - a.peso || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true });
  const total = (g: AssistNote[]) => g.reduce((s, n) => s + n.peso, 0);
  for (const load of plan.cargas) {
    if (!rest.has(load.placa)) continue;
    const room = () => rest.get(load.placa) ?? 0;
    const board = (n: AssistNote) => { carro[n.id] = load.placa; rest.set(load.placa, room() - n.peso); };
    // Scheduled deliveries board first across every city of the vehicle, earliest date first, so a heavy unscheduled city cannot push them out.
    for (const n of notes.filter((x) => x.agendada && !carro[x.id] && load.cidades.includes(cityKey(x))).sort(first)) if (n.peso <= room()) board(n);
    for (const cidade of load.cidades) {
      const pending = notes.filter((n) => cityKey(n) === cidade && !carro[n.id]).sort(first);
      const groups = uniq(pending.map(clientGroupKey)).map((k) => pending.filter((n) => clientGroupKey(n) === k))
        .sort((x, y) => first({ ...x[0]!, peso: total(x) }, { ...y[0]!, peso: total(y) }));
      // Whole clients first, so one client is not split between trucks; then single notes fill what is left.
      for (const g of groups) if (total(g) <= room()) g.forEach(board);
      for (const n of pending) if (!carro[n.id] && n.peso <= room()) board(n);
    }
    // Delivery order stays the one suggested, listing only cities that really got a note.
    for (const cidade of load.cidades) if (!ordem[load.placa]!.includes(cidade) && notes.some((n) => carro[n.id] === load.placa && cityKey(n) === cidade)) ordem[load.placa]!.push(cidade);
  }
  const biggest = Math.max(0, ...vehicles.map((v) => v.capacidade));
  const placed = new Set(plan.cargas.flatMap((c) => c.cidades));
  for (const n of notes) if (!carro[n.id]) fora[n.id] = n.peso > biggest ? "acima_capacidade" : placed.has(cityKey(n)) ? "sem_espaco" : "sem_carro";
  return { carro, ordem, fora };
}

export type LoadView = {
  placa: string; capacidade: number; peso: number; volumes: number; ocupacao: number; excesso: number;
  notas: AssistNote[]; cidades: { cidade: string; notas: AssistNote[]; peso: number }[];
};
const byCity = (ns: AssistNote[], order: string[]) =>
  [...order.filter((c) => ns.some((n) => cityKey(n) === c)), ...uniq(ns.map(cityKey)).filter((c) => !order.includes(c)).sort((a, b) => a.localeCompare(b, "pt-BR"))]
    .map((cidade) => { const list = ns.filter((n) => cityKey(n) === cidade); return { cidade, notas: list, peso: list.reduce((s, n) => s + n.peso, 0) }; });

/** What the screen shows: one card per vehicle with exact totals, plus the notes left out grouped by city. */
export function loadsView(notes: AssistNote[], a: Assignment, vehicles: AssistVehicle[]): { cargas: LoadView[]; fora: { cidade: string; notas: AssistNote[]; peso: number }[] } {
  const cargas = vehicles.map((v) => {
    const ns = notes.filter((n) => a.carro[n.id] === v.placa);
    const peso = ns.reduce((s, n) => s + n.peso, 0);
    return {
      placa: v.placa, capacidade: v.capacidade, peso, volumes: ns.reduce((s, n) => s + n.volumes, 0),
      ocupacao: v.capacidade > 0 ? Math.round((peso / v.capacidade) * 100) : 0, excesso: Math.max(0, peso - v.capacidade),
      notas: ns, cidades: byCity(ns, a.ordem[v.placa] ?? []),
    };
  });
  return { cargas, fora: byCity(notes.filter((n) => !a.carro[n.id]), []) };
}

/** Manual adjustment: moves every note of a city from one vehicle (or from the left-out list) to another vehicle, or out. */
export function moveCity(a: Assignment, notes: AssistNote[], cidade: string, from: string | null, to: string | null): Assignment {
  if (from === to) return a;
  const carro = { ...a.carro }; const fora = { ...a.fora };
  const ordem = Object.fromEntries(Object.entries(a.ordem).map(([k, v]) => [k, [...v]]));
  for (const n of notes) {
    if (cityKey(n) !== cidade || (carro[n.id] ?? null) !== from) continue;
    if (to) { carro[n.id] = to; delete fora[n.id]; } else { delete carro[n.id]; fora[n.id] = "sem_carro"; }
  }
  if (from && ordem[from]) ordem[from] = ordem[from].filter((c) => c !== cidade);
  if (to) { const list = ordem[to] ?? (ordem[to] = []); if (!list.includes(cidade)) list.push(cidade); }
  return { carro, ordem, fora };
}

/** Next free planning numbers, one per vehicle that received notes. */
export function planNumbers(existing: string[], count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) out.push(nextPlanNumber([...existing, ...out]));
  return out;
}

const kg = (n: number) => `${Math.round(n).toLocaleString("pt-BR")} kg`;
/** Everything the AI gets. Only cities, weights and counts: no client names, values or freight. */
export function buildPrompt(p: { vehicles: AssistVehicle[]; blocks: CityBlock[]; memory: RouteMemory; orientacoes: string; hoje: string }) {
  const car = new Map(p.memory.carros.map((c) => [fold(c.placa), c]));
  const instructions = [
    "Você ajuda o escritório de uma transportadora com depósito em Teresina/PI a montar as cargas de entrega do dia.",
    "Distribua as cidades que têm notas disponíveis entre os carros informados. Você decide apenas quais cidades vão em cada carro e a ordem de entrega; o sistema calcula o peso e escolhe as notas.",
    "Regras: 1) a soma do peso das cidades de um carro não deve passar da capacidade dele; 2) junte no mesmo carro as cidades que já viajaram juntas no histórico e siga a ordem das rotas já feitas; 3) não misture cidades que o histórico nunca juntou, a menos que fiquem claramente no mesmo caminho; 4) uma cidade só pode aparecer em mais de um carro quando o peso dela não cabe em um só; 5) dê prioridade às cidades com entrega agendada em data mais próxima; 6) cidade que costuma sair sozinha (como Teresina) fica em carro próprio quando houver peso para isso; 7) se não houver carro adequado para uma cidade, coloque-a em \"fora\" com o motivo; 8) um carro pode ficar sem cidades.",
    "As orientações do escritório valem mais que o histórico. Use os nomes das cidades e as placas exatamente como recebidos e nunca invente cidade ou placa. Em \"motivo\" e \"resumo\" escreva frases curtas em português simples, sem termos técnicos.",
  ].join("\n");
  const input = [
    "CARROS DISPONÍVEIS HOJE:",
    ...p.vehicles.map((v) => { const h = car.get(fold(v.placa)); return `- ${v.placa}: capacidade ${kg(v.capacidade)}${h ? `; já fez ${h.cargas} carga(s), a maior com ${kg(h.maiorPeso)}` : "; sem cargas anteriores"}`; }),
    "", "CIDADES COM NOTAS DISPONÍVEIS (cidade | notas | clientes | peso total | nota mais pesada | agendamento mais próximo):",
    ...p.blocks.map((b) => `- ${b.cidade} | ${b.notas} | ${b.clientes} | ${kg(b.peso)} | ${kg(b.maior)} | ${b.agendada ?? "sem agendamento"}`),
    "", "HISTÓRICO POR CIDADE (cargas que já saíram):",
    ...p.memory.cidades.map((c) => c.cargas ? `- ${c.cidade}: saiu em ${c.cargas} carga(s), ${c.sozinha} sozinha${c.junto.length ? `; junto com ${c.junto.map((j) => `${j.cidade} (${j.vezes}x)`).join(", ")}` : ""}` : `- ${c.cidade}: nunca saiu em carga registrada`),
    "", "ROTAS JÁ FEITAS (ordem de entrega, quantas vezes, peso médio):",
    ...(p.memory.rotas.length ? p.memory.rotas.map((r) => `- ${r.cidades.join(" → ")} (${r.vezes}x, ${kg(r.peso)})`) : ["- nenhuma rota com mais de uma cidade ainda"]),
    "", "ORIENTAÇÕES FIXAS DO ESCRITÓRIO:", p.orientacoes.trim() || "(nenhuma)",
    "", "ORIENTAÇÕES SÓ PARA HOJE:", p.hoje.trim() || "(nenhuma)",
  ].join("\n");
  return { instructions, input };
}

export const PLAN_SCHEMA = {
  type: "object", additionalProperties: false, required: ["cargas", "fora", "resumo"],
  properties: {
    cargas: { type: "array", items: { type: "object", additionalProperties: false, required: ["placa", "cidades", "motivo"],
      properties: { placa: { type: "string" }, cidades: { type: "array", items: { type: "string" } }, motivo: { type: "string" } } } },
    fora: { type: "array", items: { type: "object", additionalProperties: false, required: ["cidade", "motivo"], properties: { cidade: { type: "string" }, motivo: { type: "string" } } } },
    resumo: { type: "string" },
  },
} as const;
