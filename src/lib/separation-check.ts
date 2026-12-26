import Decimal from "decimal.js";
import { fiscalItems } from "./returns-rules";

export type CheckNote = { id: string; numero?: string | null; cliente?: string | null; cnpj_destinatario?: string | null; fornecedor?: string | null; cidade?: string | null; uf?: string | null; itens_xml?: unknown };
export type CheckAsk = { notaId: string; numero: string; cliente: string; cnpj: string | null; quantidade: number };
export type CheckProduct = { key: string; codigo: string; descricao: string; unidade: string; total: number; pedidos: CheckAsk[] };
export type Discrepancy = { key: string; tipo: "sobra" | "falta"; quantidade: number };
export type Clue = { notaId: string; numero: string; cliente: string; cnpj: string | null; key: string; codigo: string; descricao: string; unidade: string; tipo: "sobra" | "falta"; pede: number; pontos: number; motivo: string };
export type CheckIndex = { produtos: CheckProduct[]; semItens: string[] };
export type ClueLevel = "alta" | "media" | "baixa";

const same = (a: number, b: number) => Math.abs(a - b) < 0.0005;
const qty = (n: number) => new Decimal(n).toDecimalPlaces(3).toNumber().toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const reversed = (n: number) => (Number.isInteger(n) && n >= 10 ? Number(String(n).split("").reverse().join("")) : NaN);

/** Products of an inbound load with every note that asks for them (same key as the picklist: supplier + code + unit). Notes without stored items are reported, never guessed. */
export function separationProducts(notes: CheckNote[]): CheckIndex {
  const map = new Map<string, CheckProduct & { sum: Decimal; byNote: Map<string, Decimal> }>();
  const semItens: string[] = [];
  for (const n of notes) {
    const items = fiscalItems(n.itens_xml);
    if (!items.length) { semItens.push(String(n.numero ?? "")); continue; }
    for (const i of items) {
      const unidade = i.unidade.trim().toUpperCase();
      const key = `${(n.fornecedor ?? "").trim().toUpperCase()}|${i.codigo.trim()}|${unidade}`;
      let p = map.get(key);
      if (!p) { p = { key, codigo: i.codigo.trim(), descricao: i.descricao.trim(), unidade, total: 0, pedidos: [], sum: new Decimal(0), byNote: new Map() }; map.set(key, p); }
      p.sum = p.sum.plus(i.quantidade);
      const prev = p.byNote.get(n.id);
      if (prev) p.byNote.set(n.id, prev.plus(i.quantidade));
      else { p.byNote.set(n.id, new Decimal(i.quantidade)); p.pedidos.push({ notaId: n.id, numero: String(n.numero ?? ""), cliente: n.cliente ?? "", cnpj: n.cnpj_destinatario ?? null, quantidade: 0 }); }
    }
  }
  const produtos = [...map.values()].map(({ sum, byNote, ...p }) => ({
    ...p, total: sum.toNumber(),
    pedidos: p.pedidos.map((a) => ({ ...a, quantidade: (byNote.get(a.notaId) ?? new Decimal(0)).toNumber() })).sort((a, b) => a.numero.localeCompare(b.numero, "pt-BR", { numeric: true })),
  })).sort((a, b) => a.descricao.localeCompare(b.descricao, "pt-BR", { numeric: true }) || a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }));
  return { produtos, semItens };
}

const words = (s: string) => new Set(s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/[^A-Z0-9]+/).filter((w) => w.length >= 2));
/** Products of the same load whose description looks like the given one: the usual source of a swapped separation. */
export function similarProducts(produtos: CheckProduct[], key: string, limit = 6): CheckProduct[] {
  const base = produtos.find((p) => p.key === key);
  if (!base) return [];
  const a = words(base.descricao);
  return produtos.filter((p) => p.key !== key).map((p) => {
    const b = words(p.descricao); let hit = 0;
    for (const w of a) if (b.has(w)) hit += 1;
    return { p, score: hit / Math.max(1, a.size + b.size - hit) };
  }).filter((x) => x.score >= 0.5).sort((x, y) => y.score - x.score).slice(0, limit).map((x) => x.p);
}

export const clueLevel = (pontos: number): ClueLevel => (pontos >= 80 ? "alta" : pontos >= 50 ? "media" : "baixa");

/**
 * Where a leftover or a shortage probably comes from. A leftover means some note that asks for the product took less;
 * a shortage means some note took more (or took it in place of another product). Every clue is arithmetic over the
 * quantities of the fiscal notes; nothing is written and nothing is assumed about notes without stored items.
 */
export function separationClues(produtos: CheckProduct[], itens: Discrepancy[]): Clue[] {
  const byKey = new Map(produtos.map((p) => [p.key, p]));
  const perNote = new Map<string, { key: string; descricao: string; quantidade: number }[]>();
  for (const p of produtos) for (const a of p.pedidos) perNote.set(a.notaId, [...(perNote.get(a.notaId) ?? []), { key: p.key, descricao: p.descricao, quantidade: a.quantidade }]);
  const best = new Map<string, Clue>();
  const add = (p: CheckProduct, a: CheckAsk, tipo: Discrepancy["tipo"], pontos: number, motivo: string) => {
    const k = `${a.notaId}|${p.key}|${tipo}`;
    const old = best.get(k);
    if (!old || pontos > old.pontos) best.set(k, { notaId: a.notaId, numero: a.numero, cliente: a.cliente, cnpj: a.cnpj, key: p.key, codigo: p.codigo, descricao: p.descricao, unidade: p.unidade, tipo, pede: a.quantidade, pontos, motivo });
  };

  for (const d of itens) {
    const p = byKey.get(d.key);
    if (!p || !(d.quantidade > 0)) continue;
    const Q = d.quantidade; const u = p.unidade;
    for (const a of p.pedidos) {
      const N = a.quantidade;
      const levado = d.tipo === "sobra" ? N - Q : N + Q;
      if (d.tipo === "sobra" && same(N, Q)) { add(p, a, d.tipo, 100, `Pede exatamente ${qty(Q)} ${u}: este produto pode ter ficado sem separar nesta nota.`); continue; }
      if (d.tipo === "falta" && same(N, Q)) { add(p, a, d.tipo, 85, `Pede ${qty(N)} ${u}: pode ter sido separada duas vezes (levou ${qty(levado)}).`); continue; }
      if (d.tipo === "sobra" && N < Q) {
        const par = p.pedidos.find((b) => b.notaId !== a.notaId && same(N + b.quantidade, Q));
        if (par) add(p, a, d.tipo, 65, `Pede ${qty(N)} ${u}; junto com a NF ${par.numero} (${qty(par.quantidade)}) dá exatamente ${qty(Q)}: as duas podem ter ficado sem este produto.`);
        else add(p, a, d.tipo, 15, `Pede ${qty(N)} ${u}: sozinha não explica a sobra, mas pode ser parte dela.`);
        continue;
      }
      const outra = p.pedidos.find((b) => b.notaId !== a.notaId && same(b.quantidade, levado));
      const linha = (perNote.get(a.notaId) ?? []).find((x) => x.key !== p.key && same(x.quantidade, levado));
      const head = `Pede ${qty(N)} ${u}; pode ter levado ${qty(levado)}`;
      if (same(reversed(N), levado)) add(p, a, d.tipo, 80, `${head}: os números podem ter sido lidos invertidos (${qty(N)} ↔ ${qty(levado)}).`);
      else if (outra) add(p, a, d.tipo, 70, `${head}, que é a quantidade deste produto na NF ${outra.numero}.`);
      else if (linha) add(p, a, d.tipo, 60, `${head}, que é a quantidade de outro produto da mesma nota (${linha.descricao}).`);
      else if (same(levado, N * 10) || same(levado * 10, N)) add(p, a, d.tipo, 55, `${head}: pode ser confusão entre caixa e unidade.`);
      else add(p, a, d.tipo, 30, `${head}.`);
    }
  }

  // A leftover and a shortage of the same size usually mean one product went in place of the other.
  for (const s of itens.filter((x) => x.tipo === "sobra")) for (const f of itens.filter((x) => x.tipo === "falta")) {
    const A = byKey.get(s.key); const B = byKey.get(f.key);
    if (!A || !B || A.key === B.key || !same(s.quantidade, f.quantidade)) continue;
    const Q = s.quantidade;
    for (const a of A.pedidos) {
      const b = B.pedidos.find((x) => x.notaId === a.notaId);
      if (b && same(a.quantidade - b.quantidade, Q)) add(A, a, "sobra", 130, `Pede ${qty(a.quantidade)} de ${A.descricao} e ${qty(b.quantidade)} de ${B.descricao}: as quantidades das duas linhas podem ter sido trocadas.`);
      else if (b && a.quantidade >= Q) add(A, a, "sobra", 90, `Pede os dois produtos: ${qty(Q)} ${B.unidade} de ${B.descricao} podem ter ido no lugar de ${A.descricao}.`);
      else if (!b && same(a.quantidade, Q)) add(A, a, "sobra", 120, `Troca provável: pede ${qty(Q)} ${A.unidade} de ${A.descricao} e pode ter levado ${B.descricao} no lugar.`);
      else if (!b && a.quantidade > Q) add(A, a, "sobra", 60, `Pede ${qty(a.quantidade)} de ${A.descricao}: ${qty(Q)} podem ter saído como ${B.descricao}.`);
    }
  }
  return [...best.values()].sort((x, y) => y.pontos - x.pontos || x.numero.localeCompare(y.numero, "pt-BR", { numeric: true }));
}

export type AiSuspect = { notaId: string; numero: string; codigo: string; chance: ClueLevel; motivo: string };
export type AiCheck = { resumo: string; suspeitas: AiSuspect[]; conferir: string[] };

export const CHECK_SCHEMA = {
  type: "object", additionalProperties: false, required: ["resumo", "suspeitas", "conferir"],
  properties: {
    resumo: { type: "string" },
    suspeitas: { type: "array", items: { type: "object", additionalProperties: false, required: ["nota", "codigo", "chance", "motivo"],
      properties: { nota: { type: "string" }, codigo: { type: "string" }, chance: { type: "string", enum: ["alta", "media", "baixa"] }, motivo: { type: "string" } } } },
    conferir: { type: "array", items: { type: "string" } },
  },
} as const;

/** What the AI reads: only the products in question, look-alike products, the arithmetic clues and the other lines of the suspect notes. */
export function buildCheckPrompt(produtos: CheckProduct[], itens: Discrepancy[], clues: Clue[]) {
  const byKey = new Map(produtos.map((p) => [p.key, p]));
  const line = (p: CheckProduct) => `${p.codigo} | ${p.descricao} | ${p.unidade} | total ${qty(p.total)} | notas: ${p.pedidos.slice(0, 80).map((a) => `NF ${a.numero}=${qty(a.quantidade)}`).join(", ")}`;
  const asked = itens.flatMap((d) => { const p = byKey.get(d.key); return p ? [{ d, p }] : []; });
  const look = new Map<string, CheckProduct>();
  for (const { p } of asked) for (const s of similarProducts(produtos, p.key)) if (!asked.some((x) => x.p.key === s.key)) look.set(s.key, s);
  const suspects = [...new Set(clues.slice(0, 15).map((c) => c.notaId))];
  const others = suspects.map((id) => {
    const rows = produtos.flatMap((p) => p.pedidos.filter((a) => a.notaId === id).map((a) => `${p.codigo} ${p.descricao} = ${qty(a.quantidade)} ${p.unidade}`)).slice(0, 25);
    return `NF ${clues.find((c) => c.notaId === id)?.numero ?? ""}: ${rows.join("; ")}`;
  });
  const instructions = [
    "Você ajuda o depósito de uma transportadora a achar erro de separação de mercadoria.",
    "A carga chega e é separada por nota fiscal. No final sobrou ou faltou produto: alguma nota foi separada errada.",
    "Sobra de um produto: alguma nota que pede esse produto levou menos, ou levou outro produto no lugar. Falta: alguma nota levou a mais, levou em dobro, ou levou esse produto no lugar de outro parecido.",
    "Use somente as notas, os produtos e as quantidades informados. Nunca invente nota, produto ou quantidade. Se os dados não bastarem, diga isso no resumo.",
    "Dê prioridade a: quantidade igual à sobra/falta, troca entre produtos de nome parecido, números invertidos, caixa confundida com unidade e quantidade de outra nota ou de outra linha.",
    "Responda em português simples, para quem trabalha no depósito. 'resumo': até 3 frases dizendo por onde começar. 'suspeitas': no máximo 8, da mais provável para a menos provável, com o número da nota como aparece nos dados, o código do produto e um motivo curto com as quantidades. 'conferir': até 4 dicas curtas do que contar no depósito (por exemplo, produto parecido que vale conferir).",
  ].join("\n");
  const input = [
    "SOBROU / FALTOU:", ...asked.map(({ d, p }) => `- ${d.tipo === "sobra" ? "SOBROU" : "FALTOU"} ${qty(d.quantidade)} ${p.unidade} de ${p.codigo} ${p.descricao}`),
    "", "NOTAS QUE PEDEM ESSES PRODUTOS:", ...asked.map(({ p }) => line(p)),
    "", "PRODUTOS PARECIDOS NA MESMA CARGA:", ...(look.size ? [...look.values()].map(line) : ["(nenhum)"]),
    "", "PISTAS CALCULADAS PELO SISTEMA (maior pontuação = mais provável):", ...(clues.length ? clues.slice(0, 25).map((c) => `- NF ${c.numero} | ${c.codigo} | ${c.pontos} | ${c.motivo}`) : ["(nenhuma)"]),
    "", "OUTROS PRODUTOS DAS NOTAS SUSPEITAS:", ...(others.length ? others : ["(nenhuma)"]),
  ].join("\n");
  return { instructions, input };
}

/** Keeps only suspects that exist in the load: the note must ask for the cited product, or at least exist when the code is a look-alike. */
export function sanitizeCheck(raw: unknown, produtos: CheckProduct[]): AiCheck {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const digits = (s: string) => s.replace(/\D/g, "").replace(/^0+/, "");
  const asks = produtos.flatMap((p) => p.pedidos.map((a) => ({ a, p })));
  const suspeitas: AiSuspect[] = [];
  for (const s of Array.isArray(o["suspeitas"]) ? (o["suspeitas"] as Record<string, unknown>[]) : []) {
    const nota = digits(text(s?.["nota"], 30)); const codigo = text(s?.["codigo"], 60); const motivo = text(s?.["motivo"], 400);
    const chance = s?.["chance"] === "alta" || s?.["chance"] === "media" ? s["chance"] : "baixa";
    if (!nota || !motivo) continue;
    const hit = asks.find((x) => digits(x.a.numero) === nota && x.p.codigo === codigo) ?? asks.find((x) => digits(x.a.numero) === nota);
    if (!hit || suspeitas.some((x) => x.notaId === hit.a.notaId && x.codigo === codigo)) continue;
    suspeitas.push({ notaId: hit.a.notaId, numero: hit.a.numero, codigo, chance, motivo });
    if (suspeitas.length === 8) break;
  }
  const conferir = (Array.isArray(o["conferir"]) ? o["conferir"] : []).map((x) => text(x, 300)).filter(Boolean).slice(0, 4);
  return { resumo: text(o["resumo"], 900), suspeitas, conferir };
}
