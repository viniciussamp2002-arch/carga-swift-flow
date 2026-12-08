import { matchProof, type ProofCandidate, type ProofReading } from "./proof-match";

const label = (r: ProofReading) => String(r.numero ?? "").trim() || (r.chave ? `chave …${String(r.chave).replace(/\D/g, "").slice(-6)}` : "");

/**
 * Grouped delivery: each photo may show several receipts. A receipt pre-selects a note only when it points to
 * exactly one note of the romaneio (first photo wins); everything else is listed for the operator to decide.
 */
export function assignGroupedProofs(photos: ProofReading[][], notes: ProofCandidate[]) {
  const byNote: Record<string, number> = {};
  const unmatched: { photo: number; label: string }[] = [];
  photos.forEach((readings, photo) => {
    for (const r of readings) {
      const m = matchProof(r, notes);
      if (m.status === "identificado") { if (byNote[m.nota_id] === undefined) byNote[m.nota_id] = photo; }
      else { const l = label(r); if (l && !unmatched.some((u) => u.photo === photo && u.label === l)) unmatched.push({ photo, label: l }); }
    }
  });
  return { byNote, unmatched };
}
