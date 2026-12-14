import { describe, expect, it } from "vitest";
import { cameraCrop } from "./camera-crop";

describe("captura só do interior do molde", () => {
  it("recorta o vídeo paisagem exibido numa câmera vertical sem incluir o exterior", () => {
    const crop = cameraCrop(1920, 1080, { left: 0, top: 0, width: 428, height: 660 }, { left: 12, top: 289.6, width: 404, height: 80.8 });
    expect(crop.x).toBeCloseTo(629.454545);
    expect(crop.y).toBeCloseTo(473.890909);
    expect(crop.width).toBeCloseTo(661.090909);
    expect(crop.height).toBeCloseTo(132.218182);
    expect(crop.width / crop.height).toBeCloseTo(5);
  });
  it("compensa o corte vertical do object-cover e a posição da câmera na tela", () => {
    expect(cameraCrop(600, 1200, { left: 20, top: 30, width: 600, height: 400 }, { left: 70, top: 180, width: 500, height: 100 })).toEqual({ x: 50, y: 550, width: 500, height: 100 });
  });
});