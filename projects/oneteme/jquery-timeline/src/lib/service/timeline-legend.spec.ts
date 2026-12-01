import type { DataItem } from 'vis-timeline';
import { buildLegendChips, filterItemsByLegend } from './timeline-legend';

const item = (id: number): DataItem => ({ id, start: 0, content: String(id) }) as DataItem;

describe('buildLegendChips', () => {
  const types = new Map<number, string>([[1, 'rest'], [2, 'rest'], [3, 'jdbc']]);

  it('déduit les chips des types présents, avec leur effectif', () => {
    const chips = buildLegendChips({}, types, new Set());
    expect(chips.map(c => [c.key, c.label, c.count, c.active])).toEqual([
      ['rest', 'rest', 2, true],
      ['jdbc', 'jdbc', 1, true],
    ]);
  });

  it('respecte l\'ordre, les libellés et les couleurs des entries', () => {
    const chips = buildLegendChips(
      { entries: [{ key: 'jdbc', label: 'JDBC', color: '#f00' }, { key: 'rest', label: 'HTTP' }] },
      types,
      new Set(['rest']),
    );
    expect(chips.map(c => [c.key, c.label, c.color, c.active])).toEqual([
      ['jdbc', 'JDBC', '#f00', true],
      ['rest', 'HTTP', undefined, false],
    ]);
  });

  it('masque les types sans ligne, sauf si hideEmpty vaut false', () => {
    const entries = [{ key: 'rest' }, { key: 'ftp' }];
    expect(buildLegendChips({ entries }, types, new Set()).map(c => c.key)).toEqual(['rest']);
    expect(buildLegendChips({ entries, hideEmpty: false }, types, new Set()).map(c => c.key)).toEqual(['rest', 'ftp']);
  });
});

describe('filterItemsByLegend', () => {
  const items = [item(1), item(2), item(3)];
  const types = new Map<number, string>([[1, 'rest'], [2, 'jdbc']]);

  it('retire les types masqués et garde les items sans type', () => {
    expect(filterItemsByLegend(items, types, new Set(['rest'])).map(i => i.id)).toEqual([2, 3]);
  });

  it('renvoie tout sans type masqué', () => {
    expect(filterItemsByLegend(items, types, new Set()).length).toBe(3);
  });
});
