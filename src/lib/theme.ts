/** Colours live in src/styles.css; this only decides which class the page carries. */
export type Theme = "classico" | "executive" | "executive_dark" | "vivo";
export const DEFAULT_THEME: Theme = "executive";
export const THEME_STORAGE_KEY = "tm-tema";
export const THEMES: { value: Theme; label: string; hint: string }[] = [
  { value: "classico", label: "Tema clássico", hint: "Aparência clara original" },
  { value: "executive", label: "Executive", hint: "Nova identidade clara" },
  { value: "executive_dark", label: "Executive Dark", hint: "Nova identidade noturna" },
  { value: "vivo", label: "Vivo", hint: "Branco, preto e cores alegres" },
];

export function isTheme(v: unknown): v is Theme {
  return v === "classico" || v === "executive" || v === "executive_dark" || v === "vivo";
}

/** Saved choice on this device; the old night-mode switch ("tm-theme" = dark) becomes Executive Dark, anything else the default. */
export function storedTheme(saved: string | null, legacy: string | null): Theme {
  if (isTheme(saved)) return saved;
  return legacy === "dark" ? "executive_dark" : DEFAULT_THEME;
}

/** The account's saved choice always wins. An account with none gets the default (or Executive Dark if this device used the old night mode), never whatever the previous person on this computer was using. */
export function resolveTheme(account: unknown, legacy: string | null): Theme {
  return isTheme(account) ? account : storedTheme(null, legacy);
}

export function themeClasses(t: Theme): { classic: boolean; dark: boolean; vivid: boolean } {
  return { classic: t === "classico", dark: t === "executive_dark", vivid: t === "vivo" };
}

export function applyTheme(t: Theme) {
  const c = themeClasses(t), el = document.documentElement.classList;
  el.toggle("theme-classic", c.classic);
  el.toggle("dark", c.dark);
  el.toggle("theme-vivid", c.vivid);
}

/** Runs before the first paint so a saved theme never flashes the default one. Mirrors storedTheme + applyTheme. */
export const THEME_BOOT_SCRIPT = `try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t!=="classico"&&t!=="executive"&&t!=="executive_dark"&&t!=="vivo")t=localStorage.getItem("tm-theme")==="dark"?"executive_dark":"executive";var c=document.documentElement.classList;c.toggle("theme-classic",t==="classico");c.toggle("dark",t==="executive_dark");c.toggle("theme-vivid",t==="vivo")}catch(e){}`;
