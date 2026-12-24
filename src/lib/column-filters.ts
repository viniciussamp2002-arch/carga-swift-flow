/** Shared column-header filter logic: multi-value selections combined across columns over all rows (not only the visible page). */
export type ColFilters = Record<string, string[]>;
export type SortLevel = { key: string; dir: "asc" | "desc" };
export type ColSort = (SortLevel & { then?: SortLevel[]; default?: true }) | null;
export type Getters<T> = Record<string, (r: T) => string>;

export const sortLevels = (sort: ColSort): SortLevel[] => sort ? [{ key: sort.key, dir: sort.dir }, ...(sort.then ?? [])] : [];

/** Keep the first chosen column primary; later choices break ties without scattering its groups. */
export function addColumnSort(sort: ColSort, key: string, dir: SortLevel["dir"]): ColSort {
  const levels = sort?.default ? [] : sortLevels(sort);
  const index = levels.findIndex(level => level.key === key);
  if (index < 0) levels.push({ key, dir });
  else levels[index] = { key, dir };
  const [first, ...then] = levels;
  return first ? { ...first, ...(then.length ? { then } : {}) } : null;
}

/** Accept old single-column URLs as well as multi-level ordering. */
export function parseColumnSort(value: unknown): ColSort {
  const valid = (v: unknown): v is SortLevel => !!v && typeof v === "object" && "key" in v && typeof v.key === "string" && "dir" in v && (v.dir === "asc" || v.dir === "desc");
  if (!valid(value)) return null;
  let sort: ColSort = { key: value.key, dir: value.dir };
  if ("then" in value && Array.isArray(value.then)) {
    for (const level of value.then) if (valid(level)) sort = addColumnSort(sort, level.key, level.dir);
  }
  return sort;
}

export const EMPTY_VALUE = "(vazio)";
const norm = (v: string) => (v ?? "").trim() || EMPTY_VALUE;

export function distinctValues<T>(rows: T[], get: (r: T) => string): string[] {
  return [...new Set(rows.map((r) => norm(get(r))))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
}

export function applyColumnFilters<T>(rows: T[], filters: ColFilters, get: Getters<T>): T[] {
  const active = Object.entries(filters).filter(([k, v]) => v.length && get[k]);
  if (!active.length) return rows;
  return rows.filter((r) => active.every(([k, vals]) => vals.includes(norm(get[k]!(r)))));
}

export function sortRows<T>(rows: T[], sort: ColSort, get: Getters<T>, numeric: Record<string, (r: T) => number> = {}): T[] {
  const levels = sortLevels(sort).filter(level => get[level.key] || numeric[level.key]);
  if (!levels.length) return rows;
  return [...rows].sort((a, b) => {
    for (const level of levels) {
      const g = get[level.key]; const n = numeric[level.key];
      const difference = n ? n(a) - n(b) : g!(a).localeCompare(g!(b), "pt-BR", { numeric: true });
      if (difference && !Number.isNaN(difference)) return difference * (level.dir === "asc" ? 1 : -1);
    }
    return 0;
  });
}

export const hasActiveFilters = (f: ColFilters) => Object.values(f).some((v) => v.length > 0);

export type FilterOption = { value: string; count: number };

/** Excel-style cascade: options of one column come only from rows passing every other active filter; selected values stay listed. */
export function cascadeOptions<T>(rows: T[], filters: ColFilters, get: Getters<T>, key: string): { total: number; options: FilterOption[] } {
  const g = get[key];
  if (!g) return { total: 0, options: [] };
  const others = Object.fromEntries(Object.entries(filters).filter(([k]) => k !== key));
  const visible = applyColumnFilters(rows, others, get);
  const counts = new Map<string, number>();
  for (const r of visible) { const v = norm(g(r)); counts.set(v, (counts.get(v) ?? 0) + 1); }
  for (const v of filters[key] ?? []) if (!counts.has(v)) counts.set(v, 0);
  const options = [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => a.value.localeCompare(b.value, "pt-BR", { numeric: true }));
  return { total: visible.length, options };
}
