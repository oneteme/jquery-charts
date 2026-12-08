import type { DataProvider } from '@oneteme/jquery-core';
import type { DataItem } from 'vis-timeline';
import {
  TimelineDate, TimelineFieldDef, TimelineId, TimelineInProgressConfig, TimelineItemProvider,
} from '../model/jquery-timeline.model';
import { decorateContent, decorateTitle } from './timeline-fields';

export interface MappedTimelineItems<T> {
  items: DataItem[];
  /** Ligne source par identifiant d'item. */
  rows: Map<TimelineId, T>;
  /** Type de légende par identifiant d'item (lignes sans type absentes). */
  types: Map<TimelineId, string>;
  /** Identifiants présents plusieurs fois : seule la dernière ligne est conservée. */
  duplicateIds: TimelineId[];
  /** `true` si au moins un item sans fin a reçu la fin « en cours ». */
  hasInProgress: boolean;
}

export interface TimelineMapOptions<T = any> {
  inProgress?: TimelineInProgressConfig;
  /** Type de légende de chaque ligne. */
  legendType?: DataProvider<string | undefined>;
  /** Champs affichés dans le libellé et le tooltip des items. */
  fields?: readonly TimelineFieldDef<T>[];
  /** Instant « maintenant » (injectable pour les tests). */
  now?: number;
}

const DEFAULT_IN_PROGRESS_CLASS = 'in-progress';

/** Transforme les lignes de données en items vis-timeline selon le mapping déclaratif. */
export function mapTimelineItems<T>(
  provider: TimelineItemProvider<T>,
  data: readonly T[] | null | undefined,
  options: TimelineMapOptions<T> = {},
): MappedTimelineItems<T> {
  const items: DataItem[] = [];
  const rows = new Map<TimelineId, T>();
  const types = new Map<TimelineId, string>();
  const positions = new Map<TimelineId, number>();
  const duplicateIds = new Set<TimelineId>();
  const inProgress = options.inProgress?.enabled ? options.inProgress : undefined;
  const fields = options.fields?.length ? options.fields : undefined;
  let hasInProgress = false;

  (data ?? []).forEach((row, idx) => {
    const id = provider.id ? provider.id(row, idx) : idx;
    const type = provider.type?.(row, idx);
    let end: TimelineDate | null | undefined = provider.end?.(row, idx);
    let className = provider.className?.(row, idx);

    if (inProgress && end == null && type !== 'point' && type !== 'box') {
      end = resolveInProgressEnd(inProgress, options.now);
      className = [className, inProgress.className ?? DEFAULT_IN_PROGRESS_CLASS].filter(Boolean).join(' ');
      hasInProgress = true;
    }

    let content = provider.content(row, idx);
    let title = provider.title?.(row, idx);
    // les items `background` n'affichent ni libellé ni tooltip utile : pas de champs
    if (fields && type !== 'background') {
      content = decorateContent(content, fields, row, idx) ?? content;
      title = decorateTitle(title, fields, row, idx);
    }

    const item: Record<string, unknown> = {
      id,
      start: provider.start(row, idx),
      content,
    };
    assignDefined(item, 'end', end ?? undefined);
    assignDefined(item, 'title', title);
    assignDefined(item, 'group', provider.group?.(row, idx));
    assignDefined(item, 'type', type);
    assignDefined(item, 'className', className);
    assignDefined(item, 'style', provider.style?.(row, idx));

    const previous = positions.get(id);
    if (previous === undefined) {
      positions.set(id, items.length);
      items.push(item as unknown as DataItem);
    } else {
      duplicateIds.add(id);
      items[previous] = item as unknown as DataItem;
      types.delete(id);
    }
    rows.set(id, row);
    const legendType = options.legendType?.(row, idx);
    if (legendType != null) types.set(id, legendType);
  });

  return { items, rows, types, duplicateIds: [...duplicateIds], hasInProgress };
}

function resolveInProgressEnd(config: TimelineInProgressConfig, now = Date.now()): TimelineDate {
  return config.end === undefined || config.end === 'now' ? now : config.end;
}

function assignDefined(target: Record<string, unknown>, key: string, value: unknown): void {
  if (value !== undefined) target[key] = value;
}
