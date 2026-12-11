import { TimelineGroupByDef, TimelineGroupDef, TimelineId, TimelineItemProvider } from '../model/jquery-timeline.model';
import type { DataGroup, DataItem } from 'vis-timeline';

/** Identifiant de la lane des items sans groupe, quand un regroupement dynamique est actif. */
export const UNGROUPED_ID = '?';

/**
 * Provider dont le groupe est celui du regroupement dynamique. Un item sans groupe est placé dans la lane
 * `UNGROUPED_ID` (sinon vis-timeline le masquerait), sauf les items `background` qui couvrent toutes les lanes.
 */
export function applyGroupBy<T>(provider: TimelineItemProvider<T>, def: Pick<TimelineGroupByDef<T>, 'group'>): TimelineItemProvider<T> {
  return {
    ...provider,
    group: (row, idx) => {
      const group = def.group(row, idx);
      if (group != null) return group;
      return provider.type?.(row, idx) === 'background' ? undefined : UNGROUPED_ID;
    },
  };
}

/**
 * Lanes d'un regroupement dynamique : une par valeur distincte de `item.group`, triées par libellé
 * (ordre naturel), et nommées par `groupLabel` appliqué à la première ligne rencontrée.
 * La lane des items sans groupe (`UNGROUPED_ID`) est nommée `fallbackLabel` et placée en dernier.
 */
export function buildGroupsFromItems<T>(
  items: readonly DataItem[],
  rows: ReadonlyMap<TimelineId, T>,
  def: Pick<TimelineGroupByDef<T>, 'groupLabel'>,
  fallbackLabel: string = UNGROUPED_ID,
): TimelineGroupDef[] {
  const seen = new Map<TimelineId, string>();
  for (const item of items) {
    const value = item.group as TimelineId | undefined;
    if (value == null || seen.has(value)) continue;
    const row = rows.get(item.id as TimelineId);
    if (value === UNGROUPED_ID) seen.set(value, fallbackLabel);
    else seen.set(value, def.groupLabel && row !== undefined ? def.groupLabel(value, row) : String(value));
  }
  return [...seen.entries()]
    .sort(([idA, a], [idB, b]) => Number(idA === UNGROUPED_ID) - Number(idB === UNGROUPED_ID) || a.localeCompare(b, undefined, { numeric: true }))
    .map(([id, content]) => ({ id, content }));
}

/**
 * Ajoute un `title` (survol natif) aux libellés texte sans titre : un libellé tronqué reste lisible en entier.
 * Les libellés HTML ne sont pas copiés, la balise apparaîtrait telle quelle dans le survol.
 */
export function withGroupTitles<G extends DataGroup>(groups: readonly G[]): G[] {
  return groups.map(group =>
    typeof group.content === 'string' && group.title === undefined && !group.content.includes('<')
      ? { ...group, title: group.content }
      : group,
  );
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
