import { mapTimelineItems } from './timeline-mapper';

describe('mapTimelineItems', () => {
  const rows = [
    { key: 'a', from: 1000, to: 2000, label: 'A' },
    { key: 'b', from: 3000, to: null, label: 'B' },
  ];
  const provider = {
    id: (r: any) => r.key,
    start: (r: any) => r.from,
    end: (r: any) => r.to,
    content: (r: any) => r.label,
  };

  it('mappe les lignes et conserve la ligne source par id', () => {
    const { items, rows: byId } = mapTimelineItems(provider, rows);
    expect(items.map(i => i.id)).toEqual(['a', 'b']);
    expect(items[0]).toEqual({ id: 'a', start: 1000, end: 2000, content: 'A' });
    expect(byId.get('b')).toBe(rows[1]);
  });

  it('omet les champs optionnels null ou undefined', () => {
    const { items } = mapTimelineItems(provider, rows);
    expect('end' in items[1]).toBeFalse();
  });

  it("utilise l'index comme id par défaut et tolère l'absence de données", () => {
    const { items } = mapTimelineItems({ start: (r: any) => r.from, content: (r: any) => r.label }, rows);
    expect(items.map(i => i.id)).toEqual([0, 1]);
    expect(mapTimelineItems(provider, null).items).toEqual([]);
  });
});
