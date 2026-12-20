import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { buildAlerts, todayISO, type ExpiryAlert } from "@/lib/expiry";
import { fleetItems, hrItems } from "@/lib/expiry-items";

/** Validity alerts of each area, only for who may open that area. Query keys start with "frota"/"rh" so any save there refreshes them. */
export type AreaAlerts = { alerts: ExpiryAlert[]; loading: boolean; error: boolean };
export function useExpiryAlerts(): { frota: AreaAlerts; rh: AreaAlerts } {
  const { canWrite, isAdmin } = useAuth();
  const today = todayISO();
  const frota = useQuery({ queryKey: ["frota", "alertas"], queryFn: () => fleetItems(supabase), enabled: canWrite, staleTime: 60_000 });
  const rh = useQuery({ queryKey: ["rh", "alertas"], queryFn: () => hrItems(supabase), enabled: isAdmin, staleTime: 60_000 });
  // Each area reports its own state, so a failure in one never hides the other's alerts.
  return {
    frota: { alerts: buildAlerts(frota.data ?? [], today), loading: canWrite && frota.isLoading, error: frota.isError },
    rh: { alerts: buildAlerts(rh.data ?? [], today), loading: isAdmin && rh.isLoading, error: rh.isError },
  };
}
