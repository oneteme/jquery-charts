import { TimelineGroupByDef, TimelineGroupDef, TimelineId } from '../model/jquery-timeline.model';
import type { DataGroup, DataItem } from 'vis-timeline';

/**
 * Lanes d'un regroupement dynamique : une par valeur distincte de `item.group`, triées par libellé
 * (ordre naturel), et nommées par `groupLabel` appliqué à la première ligne rencontrée.
 */
export function buildGroupsFromItems<T>(
  items: readonly DataItem[],
  rows: ReadonlyMap<TimelineId, T>,
  def: Pick<TimelineGroupByDef<T>, 'groupLabel'>,
): TimelineGroupDef[] {
  const seen = new Map<TimelineId, string>();
  for (const item of items) {
    const value = item.group as TimelineId | undefined;
    if (value == null || seen.has(value)) continue;
    const row = rows.get(item.id as TimelineId);
    seen.set(value, def.groupLabel && row !== undefined ? def.groupLabel(value, row) : String(value));
  }
  return [...seen.entries()]
    .sort(([, a], [, b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([id, content]) => ({ id, content }));
}

/**
 * Transforme des groupes déclarés à plat (avec `parent`) en groupes vis-timeline :
 * `nestedGroups` est renseigné sur les parents et `treeLevel` sur tous les groupes
 * dès qu'une hiérarchie existe. Les valeurs explicites de l'appelant restent prioritaires.
 */
export function buildTimelineGroups(defs: readonly TimelineGroupDef[] | null | undefined): Array<DataGroup & { treeLevel?: number }> {
  const groups = defs ?? [];
  const byId = new Map<TimelineId, TimelineGroupDef>(groups.map(g => [g.id, g]));
  const children = new Map<TimelineId, TimelineId[]>();

  for (const group of groups) {
    if (group.parent === undefined || group.parent === group.id || !byId.has(group.parent)) continue;
    children.set(group.parent, [...(children.get(group.parent) ?? []), group.id]);
  }

  const depth = (id: TimelineId): number => {
    const seen = new Set<TimelineId>();
    let level = 1;
    let parent = byId.get(id)?.parent;
    while (parent !== undefined && byId.has(parent) && !seen.has(parent)) {
      seen.add(parent);
      level++;
      parent = byId.get(parent)!.parent;
    }
    return level;
  };

  const hasHierarchy = children.size > 0;
  return groups.map(({ parent, ...group }) => {
    const nested = children.get(group.id);
    return {
      ...group,
      ...(nested && !group.nestedGroups ? { nestedGroups: nested } : {}),
      ...(hasHierarchy && group.treeLevel === undefined ? { treeLevel: depth(group.id) } : {}),
    } as DataGroup & { treeLevel?: number };
  });
}
