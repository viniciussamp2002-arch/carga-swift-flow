import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { clientRowColor, pedidoClientName, schedulingClientName } from "@/lib/client-display";

/** Display name by recipient CNPJ: the registered alias when one exists, otherwise the original XML name. */
function useClients() {
  return useQuery({
    queryKey: ["clientes-alias"],
    queryFn: async () => {
      const r = await supabase.from("clientes_agendamento").select("*").order("nome");
      if (r.error) throw r.error;
      return r.data;
    },
    staleTime: 60_000,
  });
}

/** Registered pastel row colour by recipient CNPJ, used to paint the client's rows in Agendamentos. */
export function useClientColors() {
  const { data = [] } = useClients();
  return (cnpj: string | null | undefined) => clientRowColor(cnpj, data);
}

export function useClientAliases() {
  const { data = [] } = useClients();
  return (original: string | null | undefined, cnpj: string | null | undefined) =>
    schedulingClientName(original ?? "", cnpj ?? null, data.filter((c) => c.ativo));
}

export function usePedidoClientNames() {
  const alias = useClientAliases();
  return (original: string | null | undefined, cnpj: string | null | undefined) =>
    pedidoClientName(original, alias(original, cnpj));
}

/** Active clients flagged as requiring scheduling (the names offered when a Rancheiro pedido goes to Agendamentos). */
export function useSchedulingClients() {
  const { data = [] } = useClients();
  return data.filter((c) => c.ativo && c.necessita_agendamento);
}
