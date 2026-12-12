import { describe, expect, it } from "vitest";
import { FULL_QUAD, isConvexQuad, isFullQuad, rotateQuadCw, scanSize, squareToQuad, warpQuad, type Quad } from "./photo-scan";

const px = (v: number[]) => ({ data: new Uint8ClampedArray(v.flatMap((g) => [g, g, g, 255])), width: 2, height: v.length / 2 });

describe("ajuste da foto do documento", () => {
  it("girar mantém a mesma área selecionada e o primeiro canto no alto à esquerda", () => {
    const q: Quad = [{ x: 0.1, y: 0.2 }, { x: 0.9, y: 0.2 }, { x: 0.9, y: 0.6 }, { x: 0.1, y: 0.6 }];
    const r = rotateQuadCw(q);
    expect(r[0].x).toBeCloseTo(0.4); expect(r[0].y).toBeCloseTo(0.1);
    expect(r[2].x).toBeCloseTo(0.8); expect(r[2].y).toBeCloseTo(0.9);
    const back = rotateQuadCw(rotateQuadCw(rotateQuadCw(r)));
    back.forEach((p, i) => { expect(p.x).toBeCloseTo(q[i]?.x ?? -1); expect(p.y).toBeCloseTo(q[i]?.y ?? -1); });
    expect(isFullQuad(rotateQuadCw(FULL_QUAD))).toBe(true);
  });
  it("recusa cantos cruzados ou sem área", () => {
    expect(isConvexQuad(FULL_QUAD)).toBe(true);
    expect(isConvexQuad([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 0 }, { x: 0, y: 1 }])).toBe(false);
    expect(isConvexQuad([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: 0 }, { x: 0, y: 0 }])).toBe(false);
  });
  it("o tamanho final segue a área escolhida e respeita o limite", () => {
    expect(scanSize([{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 0.5, y: 1 }, { x: 0, y: 1 }], 800, 600)).toEqual({ width: 400, height: 600 });
    expect(scanSize(FULL_QUAD, 4000, 3000)).toEqual({ width: 2000, height: 1500 });
  });
  it("leva cada canto do retângulo ao canto marcado", () => {
    const q: Quad = [{ x: 10, y: 20 }, { x: 90, y: 5 }, { x: 110, y: 80 }, { x: 0, y: 70 }];
    const m = squareToQuad(q);
    ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).forEach(([u, v], i) => { const p = m(u, v); expect(p.x).toBeCloseTo(q[i]?.x ?? -1); expect(p.y).toBeCloseTo(q[i]?.y ?? -1); });
  });
  it("grava só a área selecionada", () => {
    const src = px([10, 20, 30, 40]);
    expect([...warpQuad(src, FULL_QUAD, 2, 2)].filter((_, i) => i % 4 === 0)).toEqual([10, 20, 30, 40]);
    const right: Quad = [{ x: 1, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 1 }];
    expect([...warpQuad(src, right, 1, 2)].filter((_, i) => i % 4 === 0)).toEqual([20, 40]);
  });
});
