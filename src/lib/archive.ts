/** Lists and file helpers shared by Controle de Frota and RH/Administrativo. */
import { supabase } from "@/integrations/supabase/client";

export type DocType = { value: string; label: string };

export const VEHICLE_DOC_TYPES: DocType[] = [
  { value: "crlv", label: "CRLV (licenciamento anual)" },
  { value: "crv", label: "CRV / ATPV-e (transferência)" },
  { value: "tacografo", label: "Tacógrafo (certificado de aferição)" },
  { value: "seguro", label: "Seguro do veículo" },
  { value: "antt", label: "ANTT / RNTRC do veículo" },
  { value: "ipva", label: "IPVA" },
  { value: "inspecao", label: "Inspeção / vistoria" },
  { value: "contrato", label: "Contrato / financiamento" },
  { value: "outro", label: "Outro documento" },
];

/** Documents every vehicle is expected to have; shown per vehicle on the fleet panel. */
export const VEHICLE_KEY_DOCS = ["crlv", "crv", "tacografo", "seguro"] as const;
export const VEHICLE_KEY_LABEL: Record<(typeof VEHICLE_KEY_DOCS)[number], string> = { crlv: "CRLV", crv: "CRV / ATPV-e", tacografo: "Tacógrafo", seguro: "Seguro" };

export const COMPANY_DOC_TYPES: DocType[] = [
  { value: "contrato_social", label: "Contrato Social" },
  { value: "alteracao_contratual", label: "Alteração contratual" },
  { value: "cartao_cnpj", label: "Cartão CNPJ" },
  { value: "inscricao_estadual", label: "Inscrição estadual / municipal" },
  { value: "alvara_funcionamento", label: "Alvará de funcionamento" },
  { value: "alvara_bombeiros", label: "Alvará do Corpo de Bombeiros (AVCB)" },
  { value: "licenca_sanitaria", label: "Licença sanitária" },
  { value: "licenca_ambiental", label: "Licença ambiental" },
  { value: "rntrc", label: "RNTRC / ANTT" },
  { value: "cnd_federal", label: "Certidão negativa federal" },
  { value: "cnd_estadual", label: "Certidão negativa estadual" },
  { value: "cnd_municipal", label: "Certidão negativa municipal" },
  { value: "crf_fgts", label: "Certificado de regularidade do FGTS" },
  { value: "cndt", label: "Certidão negativa trabalhista (CNDT)" },
  { value: "certificado_digital", label: "Certificado digital" },
  { value: "seguro_carga", label: "Seguro de carga (RCTR-C / RC-DC)" },
  { value: "pgr_pcmso", label: "PGR / PCMSO" },
  { value: "contrato", label: "Contrato (aluguel, prestação de serviço)" },
  { value: "outro", label: "Outro documento" },
];

export const EMPLOYEE_DOC_TYPES: DocType[] = [
  { value: "contrato_trabalho", label: "Contrato de trabalho" },
  { value: "ficha_registro", label: "Ficha de registro" },
  { value: "ctps", label: "Carteira de trabalho" },
  { value: "rg_cpf", label: "RG / CPF" },
  { value: "cnh", label: "CNH" },
  { value: "aso", label: "ASO (exame ocupacional)" },
  { value: "toxicologico", label: "Exame toxicológico" },
  { value: "curso", label: "Curso / treinamento" },
  { value: "comprovante_residencia", label: "Comprovante de residência" },
  { value: "ferias", label: "Férias (aviso / recibo)" },
  { value: "advertencia", label: "Advertência / suspensão" },
  { value: "rescisao", label: "Rescisão" },
  { value: "outro", label: "Outro documento" },
];

export const docTypeLabel = (types: DocType[], tipo: string) => types.find((t) => t.value === tipo)?.label ?? tipo;
/** Short name used in alerts: "CRLV", "Alvará de funcionamento", or the free description of an "outro". */
export const docShortLabel = (types: DocType[], tipo: string, titulo: string) =>
  tipo === "outro" && titulo.trim() ? titulo.trim() : docTypeLabel(types, tipo).replace(/\s*\(.*\)$/, "");
/** Renewals of the same document share this key (same owner, kind and description). */
export const docKey = (owner: string, tipo: string, titulo: string) => `${owner}|${tipo}|${titulo.trim().toLowerCase()}`;

export const MAINT_TYPES: DocType[] = [
  { value: "preventiva", label: "Manutenção preventiva" },
  { value: "corretiva", label: "Manutenção corretiva" },
  { value: "troca_oleo", label: "Troca de óleo e filtros" },
  { value: "peca", label: "Compra de peça" },
  { value: "pneu", label: "Pneus / borracharia" },
  { value: "eletrica", label: "Elétrica" },
  { value: "funilaria", label: "Funilaria / pintura" },
  { value: "revisao", label: "Revisão" },
  { value: "outro", label: "Outra despesa" },
];

export const TIRE_POSITIONS = [
  "Dianteiro esquerdo", "Dianteiro direito",
  "Tração esq. externo", "Tração esq. interno", "Tração dir. interno", "Tração dir. externo",
  "Truck esq. externo", "Truck esq. interno", "Truck dir. interno", "Truck dir. externo",
  "3º eixo esq. externo", "3º eixo esq. interno", "3º eixo dir. interno", "3º eixo dir. externo",
  "Estepe",
];

export const TIRE_SIT_LABEL: Record<string, string> = { estoque: "Em estoque", em_uso: "Em uso", recapagem: "Na recapagem", descartado: "Descartado" };
export const TIRE_SIT_CLASS: Record<string, string> = {
  estoque: "bg-info/15 text-info border-info/30",
  em_uso: "bg-success/15 text-success-ink border-success/30",
  recapagem: "bg-warning/20 text-warning-tint-foreground border-warning/40",
  descartado: "bg-muted text-muted-foreground border-border",
};
export const TIRE_MOVE_LABEL: Record<string, string> = {
  instalacao: "Instalação no veículo", remocao: "Remoção para o estoque", recapagem: "Envio para recapagem",
  retorno_recapagem: "Retorno da recapagem", descarte: "Descarte",
};
/** Movements a tire can receive in its current situation (the database enforces the same rule). */
export function tireMoves(situacao: string): string[] {
  if (situacao === "estoque") return ["instalacao", "recapagem", "descarte"];
  if (situacao === "em_uso") return ["remocao", "recapagem", "descarte"];
  if (situacao === "recapagem") return ["retorno_recapagem", "descarte"];
  return [];
}

export const VINCULOS = ["CLT", "PJ", "Diarista", "Autônomo", "Estagiário", "Sócio"];
export const SALARY_TYPES: DocType[] = [
  { value: "mensal", label: "Mensal" }, { value: "quinzenal", label: "Quinzenal" }, { value: "semanal", label: "Semanal" },
  { value: "diaria", label: "Diária" }, { value: "comissao", label: "Comissão" }, { value: "viagem", label: "Por viagem" },
  { value: "pro_labore", label: "Pró-labore" },
];

export const MAX_FILE_BYTES = 20 * 1024 * 1024;

/** Sends a file to the private archive under frota/ or rh/ (each with its own access rule). */
export async function uploadArchiveFile(folder: "frota" | "rh", file: File): Promise<{ path: string; nome: string }> {
  if (file.size > MAX_FILE_BYTES) throw new Error("Arquivo acima de 20 MB");
  const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const up = await supabase.storage.from("arquivo").upload(path, file, { contentType: file.type || "application/octet-stream", upsert: false });
  if (up.error) throw new Error("Não foi possível enviar o arquivo; nada foi salvo");
  return { path, nome: file.name };
}

export async function archiveFileUrl(path: string, nome?: string | null): Promise<string> {
  const r = await supabase.storage.from("arquivo").createSignedUrl(path, 600, nome && !/\.(pdf|png|jpe?g|webp|gif)$/i.test(nome) ? { download: nome } : undefined);
  if (r.error || !r.data) throw new Error("Não foi possível abrir o arquivo");
  return r.data.signedUrl;
}

export async function removeArchiveFile(path: string | null | undefined) {
  if (path) await supabase.storage.from("arquivo").remove([path]);
}

/** "1.234,56", "152.300" or "1234.56" typed by the office; null for an empty field. */
export function parseDecimal(text: string | number | null | undefined): number | null {
  if (text === null || text === undefined) return null;
  if (typeof text === "number") return Number.isFinite(text) ? text : null;
  const t = text.trim().replace(/[R$\s]/g, "");
  if (!t) return null;
  // Brazilian typing: the comma is the decimal mark and dots group thousands ("152.300" is 152300).
  const n = Number(t.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
}
