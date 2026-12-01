import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const EMPTY: ReadonlySet<string> = new Set();
/** CNPJs of suppliers registered as Rancheiro operation; their notes live in the Rancheiro tab. */
export function useRancheiroCnpjs(): ReadonlySet<string> {
  const { data } = useQuery({
    queryKey: ["fornecedores-rancheiro"], staleTime: 5 * 60_000,
    queryFn: async () => {
      const r = await supabase.from("fornecedores").select("cnpj").eq("area_operacional", "rancheiro");
      if (r.error) throw r.error;
      return new Set((r.data ?? []).map((f) => f.cnpj.replace(/\D/g, "")));
    },
  });
  return data ?? EMPTY;
}
