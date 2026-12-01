/** Print sizing for grouped NF cells: shrink the font so the numbers stay on one line inside a fixed-width column. */
const DIGIT_EM = 0.556;
const NARROW_EM = 0.278;
const OTHER_EM = 0.64;

/** Approximate width of a text in em units (Arial metrics). */
export function textEm(text: string) {
  let em = 0;
  for (const ch of text) em += /\d/.test(ch) ? DIGIT_EM : /[\s,.;:/|-]/.test(ch) ? NARROW_EM : OTHER_EM;
  return em;
}

/**
 * Font size (px) that keeps `text` on a single line inside `widthPx`.
 * Never grows past `base`; below `min` the text keeps `min` and is allowed to wrap (`wrap: true`).
 */
export function fitOneLine(text: string, widthPx: number, base = 10, min = 5.5) {
  const em = textEm(text) * 1.04;
  if (!em || em * base <= widthPx) return { size: base, wrap: false };
  const size = Math.floor((widthPx / em) * 10) / 10;
  return size >= min ? { size, wrap: false } : { size: min, wrap: true };
}

/** Width (px) the NF column needs so the longest group fits on one line at `target` px, capped at `maxPx`. */
export function groupedNumberWidth(texts: string[], minPx: number, maxPx: number, target = 7.5, pad = 12) {
  const widest = texts.reduce((m, t) => Math.max(m, textEm(t) * 1.04), 0);
  return Math.min(maxPx, Math.max(minPx, Math.ceil(widest * target + pad)));
}
