import { describe, expect, it } from "vitest";
import { docLabel, numeroDaChave, parseCteXml, planCteLinks, type CteNote, type ParsedCte } from "./cte-import";

const K1 = "22241112345678000199550010000010521000000011";
const K2 = "22241112345678000199550010000010531000000012";
const K3 = "22241112345678000199550010000010541000000013";
const CTE = "22241233146732000143570010000007771000000019";
const xml = `<?xml version="1.0"?><cteProc xmlns="http://www.portalfiscal.inf.br/cte"><CTe><infCte Id="CTe${CTE}" versao="4.00">
<ide><cUF>22</cUF><serie>1</serie><nCT>000777</nCT><dhEmi>2026-12-05T10:00:00-03:00</dhEmi></ide>
<emit><CNPJ>33146732000143</CNPJ><xNome>TRANSPORTADORA DE CARGA MERIDA</xNome></emit>
<vPrest><vTPrest>1234.56</vTPrest></vPrest>
<infCTeNorm><infDoc><infNFe><chave>${K1}</chave></infNFe><infNFe><chave>${K2}</chave></infNFe><infNFe><chave>${K1}</chave></infNFe></infDoc></infCTeNorm>
</infCte></CTe></cteProc>`;
const cte = (numero: string, chaves: string[]): ParsedCte => ({ chave: CTE, numero, serie: "1", data_emissao: null, emitente: "", valor: null, chaves_nfe: chaves });
const note = (id: string, chave: string, doc: CteNote["doc"] = null): CteNote => ({ id, numero: id, chave_nfe: chave, doc });

describe("parseCteXml", () => {
  it("lê número, série, emissão, valor e as chaves das NF-e sem repetir", () => {
    expect(parseCteXml(xml)).toEqual({ chave: CTE, numero: "777", serie: "1", data_emissao: "2026-12-05", emitente: "TRANSPORTADORA DE CARGA MERIDA", valor: 1234.56, chaves_nfe: [K1, K2] });
  });
  it("lê XML com prefixo de namespace", () => {
    const r = parseCteXml(xml.replace(/<(\/?)(\w)/g, "<$1cte:$2").replace("<cte:?xml", "<?xml"));
    expect("error" in r ? r.error : r.numero).toBe("777");
  });
  it("recusa NF-e e arquivos que não são CT-e", () => {
    expect(parseCteXml(`<nfeProc><NFe><infNFe Id="NFe${K1}"></infNFe></NFe></nfeProc>`)).toEqual({ error: "Este arquivo é uma NF-e, não um CT-e" });
    expect(parseCteXml("<a/>")).toEqual({ error: "Não é um XML de CT-e válido" });
  });
});

describe("planCteLinks", () => {
  it("vincula notas sem documento e aponta as chaves não cadastradas", () => {
    const [p] = planCteLinks([cte("777", [K1, K2, K3])], [note("a", K1), note("b", K2)]);
    expect(p!.vincular.map((n) => n.id)).toEqual(["a", "b"]);
    expect(p!.ausentes).toEqual([K3]);
  });
  it("não sobrescreve outro documento e reconhece o mesmo CT-e já informado", () => {
    const [p] = planCteLinks([cte("777", [K1, K2, K3])], [note("a", K1, { tipo: "cte", numero: "777" }), note("b", K2, { tipo: "cte", numero: "500" }), note("c", K3, { tipo: "nfse", numero: "777" })]);
    expect(p!.vincular).toEqual([]);
    expect(p!.ja.map((n) => n.id)).toEqual(["a"]);
    expect(p!.conflitos.map((n) => n.id)).toEqual(["b", "c"]);
  });
  it("a mesma NF em dois CT-e do mesmo lote fica com o primeiro", () => {
    const [first, second] = planCteLinks([cte("777", [K1]), cte("778", [K1])], [note("a", K1)]);
    expect(first!.vincular.map((n) => n.id)).toEqual(["a"]);
    expect(second!.vincular).toEqual([]);
    expect(second!.conflitos[0]!.doc).toEqual({ tipo: "cte", numero: "777" });
  });
  it("encontra nota antiga pela lista de chaves agrupadas", () => {
    const [p] = planCteLinks([cte("777", [K2])], [{ id: "a", numero: "1052", chave_nfe: K1, chaves_agrupadas: [K1, K2], doc: null }]);
    expect(p!.vincular.map((n) => n.id)).toEqual(["a"]);
  });
});

it("mostra o número do CT-e e identifica NFS-e", () => {
  expect(docLabel({ tipo: "cte", numero: "777" })).toBe("777");
  expect(docLabel({ tipo: "nfse", numero: "12" })).toBe("NFS-e 12");
  expect(docLabel(null)).toBe("");
  expect(numeroDaChave(K1)).toBe("1052");
});
