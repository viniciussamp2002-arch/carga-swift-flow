import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { applyTheme, DEFAULT_THEME, isTheme, resolveTheme, storedTheme, THEME_STORAGE_KEY, type Theme } from "@/lib/theme";

/** Per account, so one person's unsaved choice can never be written to the next person who signs in on the same computer. */
const pendingKey = (uid: string) => `tm-tema-pendente:${uid}`;

/** Appearance of the signed-in person: applied at once, kept on the device and saved on their account so it follows them to other devices. */
export function useTheme(userId: string | undefined) {
  const [theme, setThemeState] = useState<Theme>(DEFAULT_THEME);
  const picked = useRef(false); // a choice made while the account's answer is still on its way always wins
  const show = useCallback((t: Theme) => { setThemeState(t); applyTheme(t); localStorage.setItem(THEME_STORAGE_KEY, t); }, []);
  // A choice stays "pending" on the device until the account confirms it, so leaving the page mid-save never brings the old theme back.
  const save = useCallback((uid: string, t: Theme) => {
    localStorage.setItem(pendingKey(uid), t);
    void supabase.from("profiles").update({ tema: t }).eq("id", uid).then(({ error }) => {
      if (error) { toast.error("O tema foi aplicado neste aparelho, mas não foi salvo na sua conta. Tente escolher de novo."); return; }
      if (localStorage.getItem(pendingKey(uid)) === t) localStorage.removeItem(pendingKey(uid));
    });
  }, []);

  useEffect(() => {
    const device = storedTheme(localStorage.getItem(THEME_STORAGE_KEY), localStorage.getItem("tm-theme"));
    setThemeState(device); applyTheme(device);
    if (!userId) return;
    const pending = localStorage.getItem(pendingKey(userId));
    if (isTheme(pending)) { if (pending !== device) show(pending); save(userId, pending); return; }
    let active = true;
    void supabase.from("profiles").select("tema").eq("id", userId).maybeSingle().then(({ data, error }) => {
      if (!active || picked.current || error) return;
      const t = resolveTheme(data?.tema, localStorage.getItem("tm-theme"));
      if (t !== device) show(t);
    });
    return () => { active = false; };
  }, [userId, show, save]);

  const setTheme = useCallback((t: Theme) => { picked.current = true; show(t); if (userId) save(userId, t); }, [userId, show, save]);

  return { theme, setTheme };
}
