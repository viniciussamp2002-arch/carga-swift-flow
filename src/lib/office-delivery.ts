import { supabase } from "@/integrations/supabase/client";

/** Optional resources and proof never gate office delivery; the date remains required. */
export function officeDeliveryReady({ data, busy, carregandoCarga }: { data: string; busy: boolean; carregandoCarga: boolean }) {
  return Boolean(data.trim()) && !busy && !carregandoCarga;
}

/** Uploads an office file to the private receipts bucket under the employee's own folder and returns its path. */
export async function uploadOfficeFile(file: File, userId: string, name: string): Promise<string> {
  if (!/^(image\/|application\/pdf)/.test(file.type)) throw new Error("Envie foto ou PDF");
  if (file.size > 15 * 1024 * 1024) throw new Error("Arquivo acima de 15 MB");
  const ext = (file.name.split(".").pop() || (file.type === "application/pdf" ? "pdf" : "jpg")).toLowerCase();
  const path = `escritorio/${userId}/${name}-${crypto.randomUUID()}.${ext}`;
  const up = await supabase.storage.from("comprovantes").upload(path, file, { contentType: file.type, upsert: false });
  if (up.error) throw new Error("Falha ao enviar o arquivo; nada foi registrado");
  return path;
}

/** Office delivery of one note through the audited RPC; the receipt file is optional. */
export async function deliverFromOffice(input: { notaId: string; data: string; userId: string; file?: File | null; obs?: string; motorista?: string; veiculo?: string }) {
  const path = input.file ? await uploadOfficeFile(input.file, input.userId, input.notaId) : undefined;
  const { error } = await supabase.rpc("baixa_direta_entrega", {
    _nota: input.notaId, _data: input.data, _obs: (input.obs ?? "").trim(),
    ...(path ? { _path: path } : {}),
    ...(input.motorista ? { _motorista: input.motorista } : {}),
    ...(input.veiculo ? { _veiculo: input.veiculo } : {}),
  });
  if (error) throw error;
}
