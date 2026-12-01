import type { DataItem } from 'vis-timeline';
import { TimelineId, TimelineLegendConfig, TimelineLegendEntry } from '../model/jquery-timeline.model';

export interface TimelineLegendChip {
  key: string;
  label: string;
  color?: string;
  /** Nombre de lignes de ce type. */
  count: number;
  /** `false` : les items du type sont masqués. */
  active: boolean;
}

/** Chips de la légende : `entries` (ordre et libellés de la config) ou, à défaut, types trouvés dans les données. */
export function buildLegendChips(
  config: Pick<TimelineLegendConfig, 'entries' | 'hideEmpty'>,
  types: ReadonlyMap<TimelineId, string>,
  hidden: ReadonlySet<string>,
): TimelineLegendChip[] {
  const counts = new Map<string, number>();
  types.forEach(type => counts.set(type, (counts.get(type) ?? 0) + 1));

  const entries: TimelineLegendEntry[] = config.entries ?? [...counts.keys()].map(key => ({ key }));
  const hideEmpty = config.hideEmpty !== false;
  return entries
    .map(({ key, label, color }) => ({
      key,
      label: label ?? key,
      color,
      count: counts.get(key) ?? 0,
      active: !hidden.has(key),
    }))
    .filter(chip => !hideEmpty || chip.count > 0);
}

/** Retire les items dont le type est masqué ; les items sans type restent toujours visibles. */
export function filterItemsByLegend(
  items: readonly DataItem[],
  types: ReadonlyMap<TimelineId, string>,
  hidden: ReadonlySet<string>,
): DataItem[] {
  if (hidden.size === 0) return [...items];
  return items.filter(item => {
    const type = types.get(item.id as TimelineId);
    return type === undefined || !hidden.has(type);
  });
}
