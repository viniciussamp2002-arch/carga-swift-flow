import { describe, expect, it } from "vitest";
import { canEditRomaneio, finalizationIssues, moveBlockers, romaneioFinance, romaneioProgress, romaneioSituacao, type RomaneioNote } from "./romaneio";

const nota = (id: string, status: string, extra: Partial<RomaneioNote> = {}): RomaneioNote => ({ id, numero: id, status, recebida: true, peso: 1000, volumes: 10, ...extra });
const dev = (id: string, nota: string, peso: number | null, documental = "tratada") => ({ id, controle: 1, nota_origem_id: nota, peso_devolvido: peso, documental });

describe("romaneio do Rancheiro", () => {
  it("acompanha as notas: marcar o romaneio não entrega nota nenhuma", () => {
    const notes = [nota("1", "entregue"), nota("2", "em_rota"), nota("3", "disponivel")];
    const p = romaneioProgress(notes, new Set(["2"]), new Set(["3"]), [dev("d", "1", 200)]);
    expect(p).toEqual({ total: 3, entregues: 1, pendentes: 2, aguardandoAprovacao: 1, comOcorrencia: 1, comDevolucao: 1 });
    expect(romaneioSituacao("faturado", notes)).toBe("Em rota");
    expect(romaneioSituacao("faturado", [nota("1", "entregue"), nota("2", "entregue")])).toBe("Entregue — pronto para finalizar");
    expect(romaneioSituacao("faturado", [nota("1", "disponivel", { planejamento_id: "p" })])).toBe("Planejado");
    expect(romaneioSituacao("preparacao", [])).toBe("Em preparação");
  });
  it("peso original − peso devolvido = peso líquido, por nota (exemplo: 1.000 − 200 = 800; frete 500 → 400)", () => {
    const f = romaneioFinance([nota("1", "entregue")], [{ nota_fiscal_id: "1", calculo: { total: 400, memoria: { total_original: 500, peso_devolvido: 200 } } }], [dev("d", "1", 200)]);
    expect(f).toMatchObject({ pesoOriginal: 1000, pesoDevolvido: 200, pesoLiquido: 800, freteOriginal: 500, freteFinal: 400, ajustes: -100, pendentes: 0, desatualizadas: 0 });
  });
  it("soma os fretes individuais das notas, sem aplicar tarifa única ao romaneio", () => {
    const f = romaneioFinance([nota("1", "entregue"), nota("2", "entregue", { peso: 500 })],
      [{ nota_fiscal_id: "1", calculo: { total: 400, memoria: { total_original: 500, peso_devolvido: 200 } } }, { nota_fiscal_id: "2", calculo: { total: 300, memoria: {} } }], [dev("d", "1", 200)]);
    expect(f).toMatchObject({ pesoOriginal: 1500, pesoDevolvido: 200, pesoLiquido: 1300, freteOriginal: 800, freteFinal: 700, ajustes: -100 });
    expect(f.linhas[1]).toMatchObject({ pesoDevolvido: 0, ajuste: 0 });
  });
  it("não desconta devolução sem peso conferido nem deixa o peso líquido negativo", () => {
    const f = romaneioFinance([nota("1", "entregue")], [{ nota_fiscal_id: "1", calculo: { total: 500, memoria: {} } }], [dev("a", "1", null), dev("b", "1", 300, "pendente")]);
    expect(f).toMatchObject({ pesoDevolvido: 0, pesoLiquido: 1000, devolucoesPendentes: 2 });
    expect(romaneioFinance([nota("1", "entregue", { peso: 100 })], [], [dev("a", "1", 150)]).pesoLiquido).toBe(0);
  });
  it("sinaliza cálculo pendente e cálculo que ainda não reflete a devolução", () => {
    const f = romaneioFinance([nota("1", "entregue"), nota("2", "entregue")], [{ nota_fiscal_id: "1", calculo: { total: 500, memoria: {} } }, { nota_fiscal_id: "2", calculo: { total: null, memoria: null } }], [dev("a", "1", 200)]);
    expect(f.pendentes).toBe(1);
    expect(f.desatualizadas).toBe(1);
  });
  it("finalização exige entregas confirmadas e devoluções conferidas, mas não o pagamento", () => {
    const p = romaneioProgress([nota("1", "entregue"), nota("2", "em_rota")], new Set(), new Set(["1"]), []);
    expect(finalizationIssues(p, [dev("a", "1", null)], 1)).toEqual({
      bloqueios: ["1 nota(s) sem entrega confirmada", "1 devolução(ões) pendente(s) de conferência ou de peso"],
      avisos: ["1 nota(s) com ocorrência em aberto", "1 nota(s) com cálculo de frete pendente"],
    });
    const ok = romaneioProgress([nota("1", "entregue")], new Set(), new Set(), []);
    expect(finalizationIssues(ok, [dev("a", "1", 200)], 0).bloqueios).toEqual([]);
  });
  it("romaneio faturado pode ser editado e dividido; finalizado fica travado", () => {
    const roms = [{ id: "a", numero: "100", status: "faturado" }, { id: "b", numero: "200", status: "faturado" }, { id: "f", numero: "300", status: "finalizado" }, { id: "p", numero: "400", status: "preparacao" }];
    expect(canEditRomaneio("faturado")).toBe(true);
    expect(canEditRomaneio("finalizado")).toBe(false);
    // notas sem romaneio podem ser divididas em vários romaneios, sem XML
    expect(moveBlockers([{ numero: "1", romaneio_id: null }, { numero: "2", romaneio_id: null }], roms, "a")).toEqual([]);
    expect(moveBlockers([{ numero: "3", romaneio_id: "a" }], roms, "b")).toEqual([]);
    expect(moveBlockers([{ numero: "3", romaneio_id: "a" }], roms, null)).toEqual([]);
    expect(moveBlockers([{ numero: "4", romaneio_id: "f" }], roms, "a")).toEqual(["O romaneio 300 já foi finalizado: as notas dele não podem ser movidas"]);
    expect(moveBlockers([{ numero: "1", romaneio_id: null }], roms, "f")).toEqual(["O romaneio 300 não aceita notas (Finalizado)"]);
    expect(moveBlockers([{ numero: "1", romaneio_id: null }], roms, "p")).toEqual(["O romaneio 400 não aceita notas (Em preparação)"]);
    expect(moveBlockers([{ numero: "3", romaneio_id: "a" }], roms, "a")).toEqual(["As notas selecionadas já estão nesse romaneio"]);
    expect(moveBlockers([], roms, "a")).toEqual(["Selecione ao menos uma nota"]);
  });
});

describe("frete alterado manualmente no romaneio", () => {
  it("o valor digitado pelo escritório vale como frete final da nota", () => {
    const f = romaneioFinance([nota("1", "entregue")], [{ nota_fiscal_id: "1", valor_manual: 250, calculo: { total: 249.7, memoria: {} } }], []);
    expect(f.freteFinal).toBe(250);
    expect(f.pendentes).toBe(0);
  });
});
