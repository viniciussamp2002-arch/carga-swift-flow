export type ManualNoteForm = {
  numero: string;
  serie: string;
  dataEmissao: string;
  chave: string;
  fornecedor: string;
  cnpjEmissor: string;
  cliente: string;
  cnpjDestinatario: string;
  cidade: string;
  uf: string;
  regiao: string;
  peso: string;
  volumes: string;
  valor: string;
  observacoes: string;
};

export const EMPTY_MANUAL_NOTE: ManualNoteForm = {
  numero: "", serie: "", dataEmissao: "", chave: "", fornecedor: "", cnpjEmissor: "",
  cliente: "", cnpjDestinatario: "", cidade: "", uf: "", regiao: "", peso: "", volumes: "", valor: "", observacoes: "",
};

export type ManualNotePayload = {
  numero: string;
  serie: string | null;
  data_emissao: string | null;
  chave_nfe: string | null;
  fornecedor: string;
  cnpj_emissor: string | null;
  cliente: string;
  cnpj_destinatario: string | null;
  cidade: string;
  uf: string;
  regiao: string | null;
  peso: number;
  volumes: number;
  valor: number;
  observacoes: string | null;
  carga_entrada_id: string;
  origem: "manual";
  status: "disponivel";
  recebida: false;
  grupo_importacao: null;
};

const digits = (value: string) => value.replace(/\D/g, "");
const normalizedNumber = (value: string) => digits(value).replace(/^0+(?=\d)/, "");

function decimal(value: string): number | null {
  let text = value.trim().replace(/^R\$\s*/, "");
  if (!text) return null;
  if (text.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function buildManualNote(form: ManualNoteForm, cargaEntradaId: string): { data: ManualNotePayload } | { error: string } {
  const numero = normalizedNumber(form.numero);
  if (!numero) return { error: "Informe o número da NF usando somente números." };
  if (!form.fornecedor.trim()) return { error: "Informe o fornecedor." };
  if (!form.cliente.trim()) return { error: "Informe o cliente / destinatário." };
  if (!form.cidade.trim()) return { error: "Informe a cidade." };
  const uf = form.uf.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(uf)) return { error: "Informe a UF com duas letras." };

  const peso = decimal(form.peso);
  if (peso === null) return { error: "Informe um peso válido, maior ou igual a zero." };
  const volumes = decimal(form.volumes);
  if (volumes === null || !Number.isInteger(volumes)) return { error: "Informe os volumes com um número inteiro maior ou igual a zero." };
  const valor = decimal(form.valor);
  if (valor === null) return { error: "Informe um valor da NF válido, maior ou igual a zero." };

  const cnpjEmissor = digits(form.cnpjEmissor);
  if (cnpjEmissor && ![11, 14].includes(cnpjEmissor.length)) return { error: "O CNPJ/CPF do emitente deve ter 11 ou 14 números." };
  const cnpjDestinatario = digits(form.cnpjDestinatario);
  if (cnpjDestinatario && ![11, 14].includes(cnpjDestinatario.length)) return { error: "O CNPJ/CPF do destinatário deve ter 11 ou 14 números." };
  const chave = digits(form.chave);
  if (chave && chave.length !== 44) return { error: "A chave de acesso deve ter 44 números." };
  const dataEmissao = form.dataEmissao.trim();
  if (dataEmissao && (!/^\d{4}-\d{2}-\d{2}$/.test(dataEmissao) || Number.isNaN(Date.parse(`${dataEmissao}T12:00:00`)))) return { error: "Informe uma data de emissão válida." };
  if (!cargaEntradaId) return { error: "Carga de entrada não identificada." };

  return { data: {
    numero,
    serie: form.serie.trim() || null,
    data_emissao: dataEmissao || null,
    chave_nfe: chave || null,
    fornecedor: form.fornecedor.trim(),
    cnpj_emissor: cnpjEmissor || null,
    cliente: form.cliente.trim(),
    cnpj_destinatario: cnpjDestinatario || null,
    cidade: form.cidade.trim(),
    uf,
    regiao: form.regiao.trim() || null,
    peso,
    volumes,
    valor,
    observacoes: form.observacoes.trim() || null,
    carga_entrada_id: cargaEntradaId,
    origem: "manual",
    status: "disponivel",
    recebida: false,
    grupo_importacao: null,
  } };
}

export function manualNumberVariants(numero: string): string[] {
  const normalized = normalizedNumber(numero);
  return Array.from({ length: 12 }, (_, index) => normalized.padStart(normalized.length + index, "0"));
}

export function isSameManualNote(existing: { numero: string; serie?: string | null; fornecedor?: string | null; cnpj_emissor?: string | null }, note: Pick<ManualNotePayload, "numero" | "serie" | "fornecedor" | "cnpj_emissor">): boolean {
  if (normalizedNumber(existing.numero) !== note.numero || (existing.serie ?? "").trim() !== (note.serie ?? "")) return false;
  const existingDocument = digits(existing.cnpj_emissor ?? "");
  if (existingDocument && note.cnpj_emissor) return existingDocument === note.cnpj_emissor;
  return (existing.fornecedor ?? "").trim().toLocaleLowerCase("pt-BR") === note.fornecedor.toLocaleLowerCase("pt-BR");
}
