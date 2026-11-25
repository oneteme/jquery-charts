import type { DataItem } from 'vis-timeline';
import {
  TimelineDate, TimelineId, TimelineInProgressConfig, TimelineItemProvider,
} from '../model/jquery-timeline.model';

export interface MappedTimelineItems<T> {
  items: DataItem[];
  /** Ligne source par identifiant d'item. */
  rows: Map<TimelineId, T>;
}

export interface TimelineMapOptions {
  inProgress?: TimelineInProgressConfig;
  /** Instant « maintenant » (injectable pour les tests). */
  now?: number;
}

const DEFAULT_IN_PROGRESS_CLASS = 'in-progress';

/** Transforme les lignes de données en items vis-timeline selon le mapping déclaratif. */
export function mapTimelineItems<T>(
  provider: TimelineItemProvider<T>,
  data: readonly T[] | null | undefined,
  options: TimelineMapOptions = {},
): MappedTimelineItems<T> {
  const items: DataItem[] = [];
  const rows = new Map<TimelineId, T>();
  const inProgress = options.inProgress?.enabled ? options.inProgress : undefined;

  (data ?? []).forEach((row, idx) => {
    const id = provider.id ? provider.id(row, idx) : idx;
    const type = provider.type?.(row, idx);
    let end: TimelineDate | null | undefined = provider.end?.(row, idx);
    let className = provider.className?.(row, idx);

    if (inProgress && end == null && type !== 'point' && type !== 'box') {
      end = resolveInProgressEnd(inProgress, options.now);
      className = [className, inProgress.className ?? DEFAULT_IN_PROGRESS_CLASS].filter(Boolean).join(' ');
    }

    const item: Record<string, unknown> = {
      id,
      start: provider.start(row, idx),
      content: provider.content(row, idx),
    };
    assignDefined(item, 'end', end ?? undefined);
    assignDefined(item, 'title', provider.title?.(row, idx));
    assignDefined(item, 'group', provider.group?.(row, idx));
    assignDefined(item, 'type', type);
    assignDefined(item, 'className', className);
    assignDefined(item, 'style', provider.style?.(row, idx));

    items.push(item as unknown as DataItem);
    rows.set(id, row);
  });

  return { items, rows };
}

function resolveInProgressEnd(config: TimelineInProgressConfig, now = Date.now()): TimelineDate {
  return config.end === undefined || config.end === 'now' ? now : config.end;
}

function assignDefined(target: Record<string, unknown>, key: string, value: unknown): void {
  if (value !== undefined) target[key] = value;
}
