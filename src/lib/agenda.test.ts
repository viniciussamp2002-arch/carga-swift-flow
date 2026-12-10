import { expect, it } from "vitest";
import { MANUAL_STAGES, STAGE_FLAGS, scheduleStage } from "./agenda";

it("shows the furthest step the office marked", () => {
  expect(scheduleStage({}, "disponivel")).toBe("nao_solicitado");
  expect(scheduleStage({ solicitado: true }, "disponivel")).toBe("solicitado");
  expect(scheduleStage({ solicitado: true, agendado: true }, "separacao")).toBe("agendado");
  expect(scheduleStage({ solicitado: true, agendado: true, entrada_realizada: true }, "separacao")).toBe("entrada");
});
it("a note on the road is Em entrega and only a delivered note is Entregue", () => {
  expect(scheduleStage({ solicitado: true }, "em_rota")).toBe("em_entrega");
  expect(scheduleStage({}, "entregue")).toBe("entregue");
});
it("choosing a status saves flags that read back as the same status", () => {
  for (const s of MANUAL_STAGES) expect(scheduleStage(STAGE_FLAGS[s], "disponivel")).toBe(s);
});
