import type { SliceCategory, SliceColumnDef, SliceConfig } from '@oneteme/jquery-organizer';
import { EMPTY_CATEGORY_KEY } from '@oneteme/jquery-organizer';
import type { DataItem } from 'vis-timeline';
import { TimelineFilterDef, TimelineId, TimelineProvider } from '../model/jquery-timeline.model';

/** Valeurs sélectionnées, par clé de filtre. Un filtre sans valeur sélectionnée n'est pas listé. */
export type TimelineFilterSelection = Record<string, string[]>;

/** Colonnes et slices confiés au panneau, alignés sur `keys` (un filtre affiché = une slice). */
export interface TimelineFilterSlices<T> {
  keys: string[];
  columns: SliceColumnDef<T>[];
  configs: SliceConfig<T>[];
}

export const DEFAULT_FILTER_TYPE_KEY = 'type';

const compareNatural = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true });

function isEmptyValue(value: unknown): boolean {
  return value == null || value === '';
}

/**
 * Filtres disponibles, dans l'ordre d'affichage : le filtre « Type » issu de `legend` prend la place de l'entrée
 * de même clé dans `organizer.filters` ; sans telle entrée, il est en premier. Les clés en double sont ignorées.
 */
export function resolveFilterDefs<T>(
  config: Pick<TimelineProvider<T>, 'legend' | 'organizer'> | null | undefined,
  typeLabel: string,
): TimelineFilterDef<T>[] {
  const legend = config?.legend;
  const organizerFilters = config?.organizer?.filters ?? [];
  let legendDef: TimelineFilterDef<T> | undefined;
  if (legend) {
    const entries = legend.entries ?? [];
    const labels = new Map(entries.map(e => [e.key, e.label ?? e.key] as const));
    const order = new Map(entries.map((e, i) => [e.key, i] as const));
    legendDef = {
      key: legend.key ?? DEFAULT_FILTER_TYPE_KEY,
      label: legend.label ?? typeLabel,
      icon: legend.icon,
      value: legend.type,
      keepEmpty: true,
      formatLabel: raw => labels.get(raw) ?? raw,
      compareKeys: (a, b) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity) || compareNatural(a, b),
    };
  }
  const defs: TimelineFilterDef<T>[] = [];
  const known = new Set<string>();
  if (legendDef && !organizerFilters.some(def => def.key === legendDef!.key)) {
    defs.push(legendDef);
    known.add(legendDef.key);
  }
  for (const def of organizerFilters) {
    if (known.has(def.key)) continue;
    known.add(def.key);
    defs.push(legendDef && def.key === legendDef.key ? legendDef : def);
  }
  return defs;
}

/**
 * Catégories d'un filtre `keepEmpty` : le panneau ajouterait une catégorie « Vide » pour les lignes sans valeur,
 * or ces lignes doivent rester visibles quelle que soit la sélection.
 */
function buildKeepEmptyCategories<T>(def: TimelineFilterDef<T>, rows: readonly T[]): SliceCategory<T>[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const value = def.value(row, 0);
    if (!isEmptyValue(value)) counts.set(String(value), (counts.get(String(value)) ?? 0) + 1);
  }
  return [...counts.keys()].sort(def.compareKeys ?? compareNatural).map(key => ({
    key,
    label: def.formatLabel ? def.formatLabel(key) : key,
    count: counts.get(key),
    filter: (row: T) => String(def.value(row, 0) ?? '') === key,
  }));
}

/** Slices du panneau « Filtrer par » : un par filtre non masqué, dans l'ordre de `defs`. */
export function buildFilterSlices<T>(
  defs: readonly TimelineFilterDef<T>[],
  hidden: ReadonlySet<string>,
  rows: readonly T[],
): TimelineFilterSlices<T> {
  const visible = defs.filter(def => !hidden.has(def.key));
  return {
    keys: visible.map(def => def.key),
    columns: visible.map(def => ({ key: def.key, header: def.label, icon: def.icon, value: def.value })),
    configs: visible.map(def => ({
      title: def.label,
      columnKey: def.key,
      multiSelect: def.singleSelect ? false : undefined,
      formatLabel: def.formatLabel,
      compareKeys: def.compareKeys ?? compareNatural,
      categories: def.keepEmpty ? buildKeepEmptyCategories(def, rows) : undefined,
    })),
  };
}

/**
 * Prédicat d'une sélection : filtres combinés en ET, valeurs d'un même filtre en OU.
 * Les filtres masqués sont ignorés. `null` si aucune sélection n'est active.
 */
export function buildFilterPredicate<T>(
  defs: readonly TimelineFilterDef<T>[],
  hidden: ReadonlySet<string>,
  selection: TimelineFilterSelection,
): ((row: T) => boolean) | null {
  const constraints: Array<(row: T) => boolean> = [];
  for (const def of defs) {
    const keys = selection[def.key];
    if (hidden.has(def.key) || !keys?.length) continue;
    const wanted = new Set(keys);
    constraints.push(row => {
      const value = def.value(row, 0);
      if (isEmptyValue(value)) return def.keepEmpty === true || wanted.has(EMPTY_CATEGORY_KEY);
      return wanted.has(String(value));
    });
  }
  return constraints.length ? row => constraints.every(match => match(row)) : null;
}

/** Items dont la ligne source vérifie le prédicat. */
export function filterItemsByRows<T>(
  items: readonly DataItem[],
  rows: ReadonlyMap<TimelineId, T>,
  predicate: ((row: T) => boolean) | null,
): DataItem[] {
  if (!predicate) return [...items];
  return items.filter(item => {
    const row = rows.get(item.id as TimelineId);
    return row === undefined || predicate(row);
  });
}

/** Sélection → clés à présélectionner dans le panneau (alignées sur `keys`). */
export function selectionToPreset(keys: readonly string[], selection: TimelineFilterSelection): string[][] {
  return keys.map(key => selection[key] ?? []);
}

/** Clés actives du panneau (alignées sur `keys`) → sélection ; les filtres sans valeur sont omis. */
export function presetToSelection(keys: readonly string[], active: readonly (readonly string[])[]): TimelineFilterSelection {
  const selection: TimelineFilterSelection = {};
  keys.forEach((key, index) => {
    if (active[index]?.length) selection[key] = [...active[index]];
  });
  return selection;
}

/** Sélection nettoyée : filtres inconnus ou masqués retirés, valeurs non textuelles ignorées. */
export function sanitizeSelection(
  value: unknown,
  defs: readonly TimelineFilterDef<any>[],
  hidden: ReadonlySet<string>,
): TimelineFilterSelection {
  const selection: TimelineFilterSelection = {};
  if (value === null || typeof value !== 'object') return selection;
  for (const def of defs) {
    const keys = (value as Record<string, unknown>)[def.key];
    if (hidden.has(def.key) || !Array.isArray(keys)) continue;
    const texts = keys.filter((k): k is string => typeof k === 'string');
    if (texts.length) selection[def.key] = texts;
  }
  return selection;
}

export function sameSelection(a: TimelineFilterSelection, b: TimelineFilterSelection): boolean {
  const keysA = Object.keys(a);
  return keysA.length === Object.keys(b).length
    && keysA.every(key => b[key] !== undefined && a[key].length === b[key].length && a[key].every(v => b[key].includes(v)));
}
