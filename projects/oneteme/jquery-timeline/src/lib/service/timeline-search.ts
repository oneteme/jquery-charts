import type { DataGroup, DataItem } from 'vis-timeline';
import { TimelineId, TimelineSearchField } from '../model/jquery-timeline.model';

export function normalizeSearchQuery(query: string | null | undefined): string {
  return (query ?? '').trim().toLowerCase();
}

/** Minuscules sans accents : « Écrêté » et « ecrete » se correspondent. */
export function foldSearchText(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/**
 * Items dont le texte contient **tous** les termes de la requête (séparés par des espaces, dans n'importe quel champ),
 * sans tenir compte de la casse ni des accents.
 * Sans `fields`, la recherche porte sur `content` et `title` de l'item, balises HTML ignorées et entités décodées.
 */
export function filterItemsByQuery<T>(
  items: readonly DataItem[],
  rows: ReadonlyMap<TimelineId, T>,
  query: string | null | undefined,
  fields?: readonly TimelineSearchField<T>[],
): DataItem[] {
  const terms = foldSearchText(query ?? '').split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [...items];

  return items.filter(item => {
    const texts = fields?.length
      ? fieldTexts(rows.get(item.id as TimelineId), fields)
      : [toText(item.content), toText(item.title)];
    const haystack = foldSearchText(texts.join('\n'));
    return terms.every(term => haystack.includes(term));
  });
}

/**
 * Ne garde que les groupes qui portent au moins un item, ou dont un descendant en porte :
 * un parent reste affiché pour ses enfants et `nestedGroups` est réduit aux enfants conservés.
 */
export function filterGroupsByItems<G extends DataGroup>(groups: readonly G[], items: readonly DataItem[]): G[] {
  const withItems = new Set<TimelineId>(items.map(i => i.group).filter((g): g is TimelineId => g != null));
  const byId = new Map<TimelineId, G>(groups.map(g => [g.id as TimelineId, g]));
  const memo = new Map<TimelineId, boolean>();

  const keep = (id: TimelineId, path: Set<TimelineId>): boolean => {
    if (memo.has(id)) return memo.get(id)!;
    if (path.has(id)) return false;
    const group = byId.get(id);
    if (!group) return false;
    path.add(id);
    const childKept = (group.nestedGroups ?? []).map(child => keep(child as TimelineId, path)).includes(true);
    path.delete(id);
    const kept = withItems.has(id) || childKept;
    memo.set(id, kept);
    return kept;
  };

  return groups
    .filter(g => keep(g.id as TimelineId, new Set()))
    .map(g => g.nestedGroups
      ? { ...g, nestedGroups: g.nestedGroups.filter(child => memo.get(child as TimelineId) === true) }
      : g);
}

function fieldTexts<T>(row: T | undefined, fields: readonly TimelineSearchField<T>[]): string[] {
  if (row == null) return [];
  return fields.map(field => {
    const value = typeof field === 'function' ? field(row) : (row as Record<string, unknown>)[field];
    return value == null ? '' : String(value);
  });
}

function toText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return decodeEntities(value.replace(/<[^>]*>/g, ' '));
  if (typeof Node !== 'undefined' && value instanceof Node) return value.textContent ?? '';
  return String(value);
}

const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] !== '#') return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
    const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}
