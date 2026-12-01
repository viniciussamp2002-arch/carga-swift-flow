import { describe, expect, it } from "vitest";
import { sharedDocTargets } from "./transport-doc";

const grupo = [{ id: "a", numero: "1052", doc: null }, { id: "b", numero: "1053", doc: null }, { id: "c", numero: "1054", doc: { tipo: "cte", numero: "777" } }];
describe("documento de transporte compartilhado", () => {
  it("aplica o número a todas as notas do agrupamento de importação de uma vez", () => {
    expect(sharedDocTargets("a", grupo.slice(0, 2), true).ids).toEqual(["a", "b"]);
  });
  it("não sobrescreve nota que já tem outro documento", () => {
    expect(sharedDocTargets("a", grupo, true)).toEqual({ ids: ["a", "b"], preservadas: ["c"] });
  });
  it("sem agrupamento, ou com a opção desligada, vincula só a nota consultada", () => {
    expect(sharedDocTargets("a", grupo, false).ids).toEqual(["a"]);
    expect(sharedDocTargets("a", [], true).ids).toEqual(["a"]);
  });
});
