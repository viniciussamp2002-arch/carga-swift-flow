/** Shared transport document (CT-e / NFS-e): which notes of an import group receive a new number. */
export type DocLink = { id: string; numero: string; doc: { tipo: string; numero: string } | null };

/**
 * A new number goes to the consulted note and, when the user keeps "apply to the import group" on, to the group's
 * notes that have no document yet. Notes already linked to another document are never overwritten here.
 */
export function sharedDocTargets(notaId: string, grupo: DocLink[], aplicarGrupo: boolean): { ids: string[]; preservadas: string[] } {
  const outros = aplicarGrupo ? grupo.filter((g) => g.id !== notaId) : [];
  return { ids: [notaId, ...outros.filter((g) => !g.doc).map((g) => g.id)], preservadas: outros.filter((g) => g.doc).map((g) => g.id) };
}
