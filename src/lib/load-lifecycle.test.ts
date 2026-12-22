import { describe, expect, it } from "vitest";
import { canAddInboundNotes, inboundStatusOptions, canAddNotesToOutboundLoad, plansLeftByNotes, canOfficeDeliverNote, canEditOutboundLoad, canRemoveOutboundNotes, canUndoOutboundLoad, notesRemovableFromOutboundLoad, validateLoadAction, type LoadInspection } from "./load-lifecycle";
const empty: LoadInspection = { numero: "TESTE", notas: 0, status: "prevista", situacao: "ativa", bloqueios: [], pode_excluir: true };
describe("inclusão complementar em cargas de entrada", () => {
  it("permite adicionar notas à carga já recebida e ativa", () => {
    expect(canAddInboundNotes({ status: "recebida", situacao: "ativa" })).toBe(true);
  });
  it("mantém inclusão antes do recebimento completo", () => {
    for (const status of ["prevista", "em_transito", "recebida_parcial"]) expect(canAddInboundNotes({ status, situacao: "ativa" })).toBe(true);
  });
  it("bloqueia cargas canceladas, arquivadas ou excluídas", () => {
    for (const situacao of ["cancelada", "arquivada", "excluida"]) expect(canAddInboundNotes({ status: "recebida", situacao })).toBe(false);
    expect(canAddInboundNotes({ status: "cancelada", situacao: "ativa" })).toBe(false);
  });
});
describe("status editável da carga de entrada", () => {
  it("oferece Recebida quando a chegada já foi confirmada e todas as notas foram recebidas", () => {
    expect(inboundStatusOptions({ data_chegada: "2026-11-30T11:01:00Z", notas_fiscais: [{ recebida: true }, { recebida: true }] })).toEqual(["prevista", "em_transito", "recebida"]);
  });
  it("oferece Recebida parcial quando ainda há nota pendente", () => {
    expect(inboundStatusOptions({ data_chegada: "2026-11-30T11:01:00Z", notas_fiscais: [{ recebida: true }, { recebida: false }] })).toEqual(["prevista", "em_transito", "recebida_parcial"]);
  });
  it("não oferece Recebida sem chegada confirmada", () => {
    expect(inboundStatusOptions({ data_chegada: null, notas_fiscais: [{ recebida: false }] })).toEqual(["prevista", "em_transito"]);
  });
});
describe("preservação de cargas", () => {
  it("permite excluir carga sem movimentação mediante justificativa", () => expect(() => validateLoadAction("excluir", "Cadastro incorreto", empty)).not.toThrow());
  for (const link of ["Recebimento", "Entrega", "Ocorrência", "Documento", "Financeiro", "Agendamento", "Nota compartilhada", "Histórico operacional"]) {
    it(`impede exclusão com ${link}`, () => expect(() => validateLoadAction("excluir", "Teste", { ...empty, pode_excluir: false, bloqueios: [link] })).toThrow("movimentação"));
  }
  for (const action of ["excluir", "cancelar", "arquivar"] as const) {
    it(`exige justificativa para ${action}`, () => expect(() => validateLoadAction(action, "  ", empty)).toThrow("justificativa"));
  }
  it("permite cancelar com histórico", () => expect(() => validateLoadAction("cancelar", "Viagem cancelada", { ...empty, pode_excluir: false })).not.toThrow());
  it("permite arquivar carga cancelada", () => expect(() => validateLoadAction("arquivar", "Encerrada", { ...empty, situacao: "cancelada" })).not.toThrow());
  it("não cancela carga arquivada", () => expect(() => validateLoadAction("cancelar", "Teste", { ...empty, situacao: "arquivada" })).toThrow("ativas"));
  it("não repete ações em carga excluída", () => expect(() => validateLoadAction("arquivar", "Teste", { ...empty, situacao: "excluida" })).toThrow("já excluída"));
});

describe("montagem de cargas de saída", () => {
  it("permite editar carga em separação e em rota", () => {
    expect(canEditOutboundLoad({ status: "separacao", situacao: "ativa" })).toBe(true);
    expect(canEditOutboundLoad({ status: "em_rota", situacao: "ativa" })).toBe(true);
  });
  it("não edita carga finalizada ou cancelada", () => {
    expect(canEditOutboundLoad({ status: "finalizada", situacao: "ativa" })).toBe(false);
    expect(canEditOutboundLoad({ status: "separacao", situacao: "cancelada" })).toBe(false);
  });
  it("remove notas somente durante separação ou carregamento", () => {
    expect(canRemoveOutboundNotes({ status: "separacao", situacao: "ativa" })).toBe(true);
    expect(canRemoveOutboundNotes({ status: "carregamento", situacao: "ativa" })).toBe(true);
    expect(canRemoveOutboundNotes({ status: "em_rota", situacao: "ativa" })).toBe(false);
    expect(canRemoveOutboundNotes({ status: "separacao", situacao: "cancelada" })).toBe(false);
  });
  it("desfaz montagem mas nunca exclui carga em rota ou finalizada", () => {
    expect(canUndoOutboundLoad({ status: "separacao", situacao: "ativa" })).toBe(true);
    expect(canUndoOutboundLoad({ status: "carregamento", situacao: "ativa" })).toBe(true);
    expect(canUndoOutboundLoad({ status: "em_rota", situacao: "ativa" })).toBe(false);
    expect(canUndoOutboundLoad({ status: "finalizada", situacao: "ativa" })).toBe(false);
    expect(canUndoOutboundLoad({ status: "separacao", situacao: "excluida" })).toBe(false);
  });
});
describe("adicionar e retirar notas de uma carga pela tela do depósito", () => {
  const livre = { status: "disponivel", carga_id: null };
  const naCarga = (status: string, situacao: string, notaStatus = "separacao") =>
    ({ status: notaStatus, carga_id: "c1", cargas: { status, situacao } });
  it("monta carga apenas com notas livres do depósito", () => {
    expect(canAddNotesToOutboundLoad([livre])).toBe(true);
    expect(canAddNotesToOutboundLoad([])).toBe(false);
    expect(canAddNotesToOutboundLoad([livre, naCarga("separacao", "ativa")])).toBe(false);
    expect(canAddNotesToOutboundLoad([{ status: "separacao", carga_id: null }])).toBe(false);
  });
  it("retira nota de carga ativa em separação ou carregamento", () => {
    expect(notesRemovableFromOutboundLoad([naCarga("separacao", "ativa")])).toHaveLength(1);
    expect(notesRemovableFromOutboundLoad([naCarga("carregamento", "ativa")])).toHaveLength(1);
  });
  it("não retira nota de carga em rota, finalizada ou cancelada", () => {
    expect(notesRemovableFromOutboundLoad([naCarga("em_rota", "ativa")])).toHaveLength(0);
    expect(notesRemovableFromOutboundLoad([naCarga("finalizada", "ativa")])).toHaveLength(0);
    expect(notesRemovableFromOutboundLoad([naCarga("separacao", "cancelada")])).toHaveLength(0);
    expect(notesRemovableFromOutboundLoad([naCarga("separacao", "excluida")])).toHaveLength(0);
  });
  it("não retira nota que já está no depósito nem nota em outro estágio", () => {
    expect(notesRemovableFromOutboundLoad([livre])).toHaveLength(0);
    expect(notesRemovableFromOutboundLoad([naCarga("separacao", "ativa", "entregue")])).toHaveLength(0);
  });
  it("retira somente as notas permitidas quando a seleção é mista", () => {
    const permitido = naCarga("separacao", "ativa");
    const resultado = notesRemovableFromOutboundLoad([livre, permitido, naCarga("em_rota", "ativa")]);
    expect(resultado).toEqual([permitido]);
  });
});

describe("baixa manual de entrega pelo escritório", () => {
  const emCarga = (status: string, situacao = "ativa", nota = status) => ({ status: nota, carga_id: "c1", cargas: { status, situacao } });
  it("permite nota sem carga", () => expect(canOfficeDeliverNote({ status: "disponivel", carga_id: null })).toBe(true));
  it("permite nota de carga em rota", () => expect(canOfficeDeliverNote(emCarga("em_rota"))).toBe(true));
  it("permite nota pendente de carga finalizada", () => expect(canOfficeDeliverNote(emCarga("finalizada", "ativa", "nao_entregue"))).toBe(true));
  it("permite carga que ainda não saiu", () => {
    expect(canOfficeDeliverNote(emCarga("separacao"))).toBe(true);
    expect(canOfficeDeliverNote(emCarga("carregamento"))).toBe(true);
  });
  it("bloqueia carga cancelada ou excluída", () => {
    expect(canOfficeDeliverNote(emCarga("em_rota", "cancelada"))).toBe(false);
    expect(canOfficeDeliverNote(emCarga("em_rota", "excluida"))).toBe(false);
  });
  it("bloqueia nota já entregue", () => expect(canOfficeDeliverNote({ status: "entregue", carga_id: null })).toBe(false));
});

describe("nota reservada em planejamento", () => {
  it("não entra direto em carga oficial enquanto estiver no planejamento", () => {
    expect(canAddNotesToOutboundLoad([{ status: "disponivel", carga_id: null, planejamento_id: "p1" }])).toBe(true);
    expect(canAddNotesToOutboundLoad([{ status: "separacao", carga_id: "c1", planejamento_id: null }])).toBe(false);
    expect(plansLeftByNotes([{ planejamento_id: "p1", planejamentos: { numero: "12" } }, { planejamento_id: "p1" }, { planejamento_id: null }, { planejamento_id: "p2", planejamentos: { numero: "13" } }]))
      .toEqual([{ id: "p1", numero: "12", notas: 2 }, { id: "p2", numero: "13", notas: 1 }]);
    expect(canAddNotesToOutboundLoad([{ status: "disponivel", carga_id: null, planejamento_id: null }])).toBe(true);
  });
  it("não permite baixa de entrega em nota recusada", () => {
    expect(canOfficeDeliverNote({ status: "devolvida", carga_id: null })).toBe(false);
  });
});

describe("officeDeliveryBlock", () => {
  it("libera nota recebida sem carga e nota de carga em rota", async () => {
    const { officeDeliveryBlock } = await import("./load-lifecycle");
    expect(officeDeliveryBlock({ status: "disponivel", carga_id: null, recebida: true })).toBeNull();
    expect(officeDeliveryBlock({ status: "em_rota", carga_id: "c", cargas: { status: "em_rota", situacao: "ativa" }, recebida: true })).toBeNull();
  });
  it("explica cada bloqueio", async () => {
    const { officeDeliveryBlock } = await import("./load-lifecycle");
    expect(officeDeliveryBlock({ status: "entregue", carga_id: null })).toMatch(/já está entregue/);
    expect(officeDeliveryBlock({ status: "devolvida", carga_id: null })).toMatch(/recusada/);
    expect(officeDeliveryBlock({ status: "disponivel", carga_id: null, recebida: false })).toMatch(/não foi recebida/);
    expect(officeDeliveryBlock({ status: "separacao", carga_id: "c", cargas: { status: "separacao", situacao: "ativa" }, recebida: true })).toBeNull();
    expect(officeDeliveryBlock({ status: "em_rota", carga_id: "c", cargas: { status: "em_rota", situacao: "cancelada" }, recebida: true })).toMatch(/não está ativa/);
  });
});
