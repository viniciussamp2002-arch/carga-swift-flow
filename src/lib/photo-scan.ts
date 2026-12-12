/** Scanner-style adjustment of a photographed document: rotate in quarter turns and straighten the area inside four corners. */
export type Pt = { x: number; y: number };
/** Corners in the order top-left, top-right, bottom-right, bottom-left, as fractions (0–1) of the picture. */
export type Quad = [Pt, Pt, Pt, Pt];

export const FULL_QUAD: Quad = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
export const isFullQuad = (q: Quad) => q.every((p, i) => Math.abs(p.x - (FULL_QUAD[i]?.x ?? 0)) < 0.004 && Math.abs(p.y - (FULL_QUAD[i]?.y ?? 0)) < 0.004);

/** The same four corners after the picture turns 90° clockwise, renamed so the first is again the top-left one. */
export function rotateQuadCw(q: Quad): Quad {
  const t = (p: Pt): Pt => ({ x: 1 - p.y, y: p.x });
  return [t(q[3]), t(q[0]), t(q[1]), t(q[2])];
}

/** A selection is usable only when the four corners form a convex shape with some area (no crossed or collapsed sides). */
export function isConvexQuad(q: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    if (!a || !b || !c) return false;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-4) return false;
    if (sign && Math.sign(cross) !== sign) return false;
    sign = Math.sign(cross);
  }
  return true;
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Size of the straightened picture: the longest opposite sides of the selection, limited to `max` pixels on the long side. */
export function scanSize(q: Quad, width: number, height: number, max = 2000): { width: number; height: number } {
  const px = q.map((p) => ({ x: p.x * width, y: p.y * height })) as Quad;
  const w = Math.max(dist(px[0], px[1]), dist(px[3], px[2])), h = Math.max(dist(px[0], px[3]), dist(px[1], px[2]));
  const k = Math.min(1, max / Math.max(w, h, 1));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

/** Projective map from the unit square (u,v) to the four corners, in the corners' own units. */
export function squareToQuad(q: Quad): (u: number, v: number) => Pt {
  const [p0, p1, p2, p3] = q;
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, sx = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, sy = p0.y - p1.y + p2.y - p3.y;
  const den = dx1 * dy2 - dy1 * dx2;
  const g = den ? (sx * dy2 - dx2 * sy) / den : 0, h = den ? (dx1 * sy - sx * dy1) / den : 0;
  const a = p1.x - p0.x + g * p1.x, b = p3.x - p0.x + h * p3.x, d = p1.y - p0.y + g * p1.y, e = p3.y - p0.y + h * p3.y;
  return (u, v) => { const w = g * u + h * v + 1; return { x: (a * u + b * v + p0.x) / w, y: (d * u + e * v + p0.y) / w }; };
}

/** Straightens the selected area of an RGBA picture into a `width`×`height` rectangle (bilinear sampling). */
export function warpQuad(src: { data: Uint8ClampedArray; width: number; height: number }, q: Quad, width: number, height: number): Uint8ClampedArray {
  const map = squareToQuad(q.map((p) => ({ x: p.x * (src.width - 1), y: p.y * (src.height - 1) })) as Quad);
  const out = new Uint8ClampedArray(width * height * 4), s = src.data, sw = src.width, sh = src.height;
  for (let y = 0; y < height; y++) {
    const v = height > 1 ? y / (height - 1) : 0;
    for (let x = 0; x < width; x++) {
      const p = map(width > 1 ? x / (width - 1) : 0, v);
      const fx = Math.min(sw - 1, Math.max(0, p.x)), fy = Math.min(sh - 1, Math.max(0, p.y));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1);
      const tx = fx - x0, ty = fy - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = (y0 * sw + x1) * 4, i01 = (y1 * sw + x0) * 4, i11 = (y1 * sw + x1) * 4, o = (y * width + x) * 4;
      for (let c = 0; c < 4; c++) {
        const top = (s[i00 + c] ?? 0) * (1 - tx) + (s[i10 + c] ?? 0) * tx, bot = (s[i01 + c] ?? 0) * (1 - tx) + (s[i11 + c] ?? 0) * tx;
        out[o + c] = top * (1 - ty) + bot * ty;
      }
    }
  }
  return out;
}
