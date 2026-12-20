import { describe, expect, it } from "vitest";
import { DEFAULT_THEME, resolveTheme, storedTheme, themeClasses, THEMES } from "./theme";

describe("temas", () => {
  it("oferece exatamente os três temas pedidos", () => {
    expect(THEMES.map((t) => t.label)).toEqual(["Tema clássico", "Executive", "Executive Dark"]);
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
  it("a preferência da conta vale mais que a do aparelho; sem preferência, fica a do aparelho", () => {
    expect(resolveTheme("executive_dark", "classico")).toBe("executive_dark");
    expect(resolveTheme(null, "classico")).toBe("classico");
    expect(resolveTheme("azul", "executive")).toBe("executive");
  });
  it("marca a página conforme o tema", () => {
    expect(themeClasses("classico")).toEqual({ classic: true, dark: false });
    expect(themeClasses("executive")).toEqual({ classic: false, dark: false });
    expect(themeClasses("executive_dark")).toEqual({ classic: false, dark: true });
  });
});
