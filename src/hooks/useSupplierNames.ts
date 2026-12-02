import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { supplierNameResolver } from "@/lib/supplier-display";

export function useSupplierNames() {
  const { data = [] } = useQuery({
    queryKey: ["supplier-display-names"],
    queryFn: async () => {
      const suppliers = [];
      for (let from = 0; ; from += 1000) {
        const r = await supabase.from("fornecedores").select("id,cnpj,nome,nome_fantasia").order("id").range(from, from + 999);
        if (r.error) throw r.error;
        suppliers.push(...r.data);
        if (r.data.length < 1000) break;
      }
      return suppliers;
    },
    staleTime: 60_000,
  });
  return useMemo(() => supplierNameResolver(data), [data]);
}