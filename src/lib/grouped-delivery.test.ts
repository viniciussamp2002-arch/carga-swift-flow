import { describe, expect, it } from "vitest";
import { assignGroupedProofs } from "./grouped-delivery";

const key = (d: string) => d.repeat(44).slice(0, 44);
const notes = [
  { id: "a", numero: "000101", serie: "1", chave_nfe: key("1") },
  { id: "b", numero: "102", serie: "1", chave_nfe: key("2") },
  { id: "c", numero: "103", serie: "1", chave_nfe: key("3") },
  { id: "d", numero: "200", serie: "1", chave_nfe: key("4") },
  { id: "e", numero: "200", serie: "2", chave_nfe: key("5") },
];

describe("baixa agrupada do romaneio", () => {
  it("uma foto com vários canhotos marca todas as notas reconhecidas", () => {
    const r = assignGroupedProofs([[{ numero: "101" }, { numero: "102" }, { chave: key("3") }]], notes);
    expect(r.byNote).toEqual({ a: 0, b: 0, c: 0 });
    expect(r.unmatched).toEqual([]);
  });
  it("várias fotos: cada nota fica com a foto em que apareceu primeiro", () => {
    const r = assignGroupedProofs([[{ numero: "101" }], [{ numero: "101" }, { numero: "103" }]], notes);
    expect(r.byNote).toEqual({ a: 0, c: 1 });
  });
  it("não marca nota ambígua nem número que não é do romaneio", () => {
    const r = assignGroupedProofs([[{ numero: "200" }, { numero: "999" }, { numero: "999" }]], notes);
    expect(r.byNote).toEqual({});
    expect(r.unmatched).toEqual([{ photo: 0, label: "200" }, { photo: 0, label: "999" }]);
  });
  it("a série desfaz a ambiguidade", () => {
    expect(assignGroupedProofs([[{ numero: "200", serie: "2" }]], notes).byNote).toEqual({ e: 0 });
  });
});
