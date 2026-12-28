import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { collectNoteXmls, xmlDownload } from "./note-xml-download";

const K1 = "31261232098703000190550010000541411812300224";
const xml = (k: string) => `<nfeProc><infNFe Id="NFe${k}"/></nfeProc>`;

describe("download dos XMLs das notas", () => {
  it("uma nota só gera um único arquivo XML", async () => {
    const r = await collectNoteXmls([{ id: "1", numero: "54141", chave_nfe: K1 }], async (k) => ({ ok: true, content: xml(k) }));
    expect(r.failures).toEqual([]);
    const d = xmlDownload(r.files, "grupo.zip");
    expect(d?.name).toBe(`NF-54141-${K1}.xml`);
    expect(strFromU8(d!.bytes)).toBe(xml(K1));
  });
  it("nota sem chave ou fora da conta é avisada, sem impedir as outras", async () => {
    const r = await collectNoteXmls([
      { id: "1", numero: "10", chave_nfe: null },
      { id: "2", numero: "11", chave_nfe: "123" },
      { id: "3", numero: "54141", chave_nfe: K1 },
    ], async (k) => ({ ok: true, content: xml(k) }));
    expect(r.files).toHaveLength(1);
    expect(r.failures).toEqual([{ numero: "10", motivo: "Nota sem chave de acesso" }, { numero: "11", motivo: "Chave de acesso inválida" }]);
    const none = await collectNoteXmls([{ id: "3", numero: "54141", chave_nfe: K1 }], async () => ({ ok: false, status: 404, message: "Nota ainda não disponível na sua conta MeuDANFE" }));
    expect(none.failures[0]?.key).toBe(K1);
    expect(none.files).toEqual([]);
    expect(none.failures[0]?.motivo).toBe("Nota ainda não disponível na sua conta MeuDANFE");
    expect(xmlDownload(none.files, "x.zip")).toBeNull();
  });
  it("recusa XML que não é da chave pedida e junta vários em um ZIP", async () => {
    const wrong = await collectNoteXmls([{ id: "3", numero: "54141", chave_nfe: K1 }], async () => ({ ok: true, content: "<nfeProc/>" }));
    expect(wrong.failures[0]?.motivo).toBe("XML de outra nota");
    const d = xmlDownload([{ name: "a.xml", content: "<a/>" }, { name: "b.xml", content: "<b/>" }], "xml-grupo.zip");
    expect(d?.name).toBe("xml-grupo.zip");
    const out = unzipSync(d!.bytes);
    expect(Object.keys(out).sort()).toEqual(["a.xml", "b.xml"]);
    expect(strFromU8(out["b.xml"]!)).toBe("<b/>");
  });
});
