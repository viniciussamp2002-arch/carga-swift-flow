import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { schedulingClientName } from "@/lib/client-display";

/** Display name by recipient CNPJ: the registered alias when one exists, otherwise the original XML name. */
export function useClientAliases() {
  const { data = [] } = useQuery({
    queryKey: ["clientes-alias"],
    queryFn: async () => {
      const r = await supabase.from("clientes_agendamento").select("*").order("nome");
      if (r.error) throw r.error;
      return r.data;
    },
    staleTime: 60_000,
  });
  return (original: string | null | undefined, cnpj: string | null | undefined) =>
    schedulingClientName(original ?? "", cnpj ?? null, data.filter((c) => c.ativo));
}
