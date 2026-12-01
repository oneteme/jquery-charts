import type { DataItem } from 'vis-timeline';
import { filterItemsByRange, isWindowingActive } from './timeline-windowing';

const item = (id: number, start: number, end?: number): DataItem => ({ id, start, end, content: '' });

describe('filterItemsByRange', () => {
  const items = [item(1, 0, 10), item(2, 20, 30), item(3, 40), item(4, 0, 100)];

  it('garde les items qui intersectent la plage, y compris ceux qui la traversent', () => {
    const ids = filterItemsByRange(items, { start: 15, end: 35 }, 0).map(i => i.id);
    expect(ids).toEqual([2, 4]);
  });

  it('traite un item sans fin comme un instant', () => {
    expect(filterItemsByRange(items, { start: 40, end: 50 }, 0).map(i => i.id)).toEqual([3, 4]);
    expect(filterItemsByRange(items, { start: 41, end: 50 }, 0).map(i => i.id)).toEqual([4]);
  });

  it('élargit la plage du padding de chaque côté', () => {
    expect(filterItemsByRange(items, { start: 11, end: 19 }, 0).map(i => i.id)).toEqual([4]);
    expect(filterItemsByRange(items, { start: 11, end: 19 }, 0.2).map(i => i.id)).toEqual([1, 2, 4]);
  });

  it('accepte des dates', () => {
    const dated = [{ id: 1, start: new Date(5), end: new Date(8), content: '' } as DataItem];
    expect(filterItemsByRange(dated, { start: new Date(6), end: new Date(7) }, 0).length).toBe(1);
  });
});

describe('isWindowingActive', () => {
  it('s\'active au-delà du seuil (50 par défaut)', () => {
    expect(isWindowingActive(undefined, 50)).toBeFalse();
    expect(isWindowingActive(undefined, 51)).toBeTrue();
    expect(isWindowingActive({ threshold: 5 }, 6)).toBeTrue();
  });

  it('peut être désactivé', () => {
    expect(isWindowingActive({ enabled: false }, 10_000)).toBeFalse();
  });
});
