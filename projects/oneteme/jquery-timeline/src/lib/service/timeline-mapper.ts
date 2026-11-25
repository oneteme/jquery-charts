import type { DataItem } from 'vis-timeline';
import { TimelineId, TimelineItemProvider } from '../model/jquery-timeline.model';

export interface MappedTimelineItems<T> {
  items: DataItem[];
  /** Ligne source par identifiant d'item. */
  rows: Map<TimelineId, T>;
}

/** Transforme les lignes de données en items vis-timeline selon le mapping déclaratif. */
export function mapTimelineItems<T>(provider: TimelineItemProvider<T>, data: readonly T[] | null | undefined): MappedTimelineItems<T> {
  const items: DataItem[] = [];
  const rows = new Map<TimelineId, T>();

  (data ?? []).forEach((row, idx) => {
    const id = provider.id ? provider.id(row, idx) : idx;
    const item: Record<string, unknown> = {
      id,
      start: provider.start(row, idx),
      content: provider.content(row, idx),
    };
    assignDefined(item, 'end', provider.end?.(row, idx) ?? undefined);
    assignDefined(item, 'title', provider.title?.(row, idx));
    assignDefined(item, 'group', provider.group?.(row, idx));
    assignDefined(item, 'type', provider.type?.(row, idx));
    assignDefined(item, 'className', provider.className?.(row, idx));
    assignDefined(item, 'style', provider.style?.(row, idx));

    items.push(item as unknown as DataItem);
    rows.set(id, row);
  });

  return { items, rows };
}

function assignDefined(target: Record<string, unknown>, key: string, value: unknown): void {
  if (value !== undefined) target[key] = value;
}
