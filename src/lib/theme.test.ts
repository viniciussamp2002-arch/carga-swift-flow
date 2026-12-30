import { describe, expect, it } from "vitest";
import { DEFAULT_THEME, resolveTheme, storedTheme, themeClasses, THEMES, THEME_BOOT_SCRIPT } from "./theme";

describe("temas", () => {
  it("acrescenta Vivo sem retirar os temas anteriores", () => {
    expect(THEMES.map((t) => t.label)).toEqual(["Tema clássico", "Executive", "Executive Dark", "Vivo"]);
  });
  it("usa Executive para quem ainda não escolheu", () => {
    expect(DEFAULT_THEME).toBe("executive");
    expect(storedTheme(null, null)).toBe("executive");
    expect(storedTheme("qualquer", "light")).toBe("executive");
  });
  it("troca o modo noturno antigo pelo Executive Dark", () => {
    expect(storedTheme(null, "dark")).toBe("executive_dark");
  });
  it("mantém a escolha salva no aparelho", () => {
    expect(storedTheme("classico", "dark")).toBe("classico");
  });
  it("a preferência da conta vale mais; conta sem preferência recebe Executive, não o tema de quem usou o computador antes", () => {
    expect(resolveTheme("executive_dark", null)).toBe("executive_dark");
    expect(resolveTheme("classico", "dark")).toBe("classico");
    expect(resolveTheme(null, null)).toBe("executive");
    expect(resolveTheme("azul", "light")).toBe("executive");
    expect(resolveTheme(null, "dark")).toBe("executive_dark");
  });
  it("marca a página conforme o tema", () => {
    expect(themeClasses("classico")).toEqual({ classic: true, dark: false, vivid: false });
    expect(themeClasses("executive")).toEqual({ classic: false, dark: false, vivid: false });
    expect(themeClasses("executive_dark")).toEqual({ classic: false, dark: true, vivid: false });
    expect(themeClasses("vivo")).toEqual({ classic: false, dark: false, vivid: true });
  });
  it("mantém Vivo na conta, no aparelho e antes de pintar a página", () => {
    expect(storedTheme("vivo", "dark")).toBe("vivo");
    expect(resolveTheme("vivo", "dark")).toBe("vivo");
    const classes = new Set(["dark", "theme-classic"]);
    const document = { documentElement: { classList: { toggle: (name: string, enabled: boolean) => enabled ? classes.add(name) : classes.delete(name) } } };
    const localStorage = { getItem: () => "vivo" };
    new Function("document", "localStorage", THEME_BOOT_SCRIPT)(document, localStorage);
    expect([...classes]).toEqual(["theme-vivid"]);
  });
});
