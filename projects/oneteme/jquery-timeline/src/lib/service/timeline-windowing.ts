import type { DataItem } from 'vis-timeline';
import { TimelineWindowingConfig } from '../model/jquery-timeline.model';

export const DEFAULT_WINDOWING_THRESHOLD = 50;
export const DEFAULT_WINDOWING_PADDING = 0.01;

export interface TimelineWindowRange {
  start: Date | number;
  end: Date | number;
}

/** Indique si le windowing s'applique pour ce nombre d'items. */
export function isWindowingActive(config: TimelineWindowingConfig | undefined, count: number): boolean {
  if (config?.enabled === false) return false;
  return count > (config?.threshold ?? DEFAULT_WINDOWING_THRESHOLD);
}

/**
 * Ne garde que les items qui intersectent la plage visible, élargie de `padding`
 * (ratio de la largeur de la plage, de chaque côté). Un item sans fin est traité comme un instant.
 */
export function filterItemsByRange(
  items: readonly DataItem[],
  range: TimelineWindowRange,
  padding = DEFAULT_WINDOWING_PADDING,
): DataItem[] {
  const start = toMs(range.start);
  const end = toMs(range.end);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return [...items];
  const margin = Math.max(0, end - start) * Math.max(0, padding);
  const from = start - margin;
  const to = end + margin;
  return items.filter(item => {
    const itemStart = toMs(item.start);
    const itemEnd = item.end == null ? itemStart : toMs(item.end);
    return itemEnd >= from && itemStart <= to;
  });
}

function toMs(value: Date | number | string): number {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}
