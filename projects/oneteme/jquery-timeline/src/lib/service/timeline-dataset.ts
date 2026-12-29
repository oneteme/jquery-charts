import type { DataSet } from 'vis-data';
import { TimelineId } from '../model/jquery-timeline.model';

interface Entry {
  id?: TimelineId;
  group?: unknown;
}

/** Égalité superficielle de deux entrées de DataSet (dates comparées par valeur). */
function sameEntry(a: object, b: object): boolean {
  if (a === b) return true;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => {
    const x = left[key];
    const y = right[key];
    if (x === y) return true;
    if (x instanceof Date && y instanceof Date) return x.getTime() === y.getTime();
    return Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((v, i) => v === y[i]);
  });
}

/**
 * Met à jour un DataSet par différence, pour que vis-timeline conserve la plage visible :
 * seules les entrées qui changent sont renvoyées à vis-data.
 */
export class DataSetSync<D extends Entry> {
  /** Dernières entrées confiées au DataSet. */
  private readonly pushed = new Map<TimelineId, D>();

  constructor(private readonly set: DataSet<any, any>) {}

  sync(next: readonly D[]): void {
    const nextIds = new Set(next.map(d => d.id as TimelineId));
    this.remove([...this.pushed.keys()].filter(id => !nextIds.has(id)));
    const changed = next.filter(d => {
      const previous = this.pushed.get(d.id as TimelineId);
      this.pushed.set(d.id as TimelineId, d);
      return previous === undefined || !sameEntry(previous, d);
    });
    if (changed.length) this.set.update(changed);
  }

  /**
   * vis-timeline ne déplace pas un item vers un autre groupe, et un item mis à jour avant la création de son groupe
   * n'est plus dessiné : les entrées dont le groupe change sont retirées, puis rajoutées par le prochain `sync`.
   */
  detachRegrouped(next: readonly D[]): void {
    if (!this.pushed.size) return;
    const nextGroups = new Map(next.map(d => [d.id as TimelineId, d.group]));
    this.remove([...this.pushed]
      .filter(([id, previous]) => nextGroups.has(id) && previous.group !== nextGroups.get(id))
      .map(([id]) => id));
  }

  private remove(ids: TimelineId[]): void {
    if (!ids.length) return;
    this.set.remove(ids);
    ids.forEach(id => this.pushed.delete(id));
  }
}
