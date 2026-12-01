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

  describe('inProgress', () => {
    it('termine les items sans fin à maintenant et ajoute la classe', () => {
      const { items } = mapTimelineItems(provider, rows, { inProgress: { enabled: true }, now: 5000 });
      expect(items[0].end).toBe(2000);
      expect(items[0].className).toBeUndefined();
      expect(items[1].end).toBe(5000);
      expect(items[1].className).toBe('in-progress');
    });

    it('accepte une fin fixe, une classe personnalisée et conserve la classe existante', () => {
      const { items } = mapTimelineItems(
        { ...provider, className: () => 'base' },
        rows,
        { inProgress: { enabled: true, end: 9999, className: 'running' } },
      );
      expect(items[1].end).toBe(9999);
      expect(items[1].className).toBe('base running');
    });

    it('ignore les points et les boxes', () => {
      const { items, hasInProgress } = mapTimelineItems({ ...provider, type: () => 'point' }, rows, { inProgress: { enabled: true } });
      expect('end' in items[1]).toBeFalse();
      expect(hasInProgress).toBeFalse();
    });

    it('indique la présence d\'items en cours', () => {
      expect(mapTimelineItems(provider, rows, { inProgress: { enabled: true } }).hasInProgress).toBeTrue();
      expect(mapTimelineItems(provider, [rows[0]], { inProgress: { enabled: true } }).hasInProgress).toBeFalse();
    });
  });

  it('dédoublonne les ids en gardant la dernière ligne et signale les doublons', () => {
    const dup = [...rows, { key: 'a', from: 9000, to: 9500, label: 'A2' }];
    const { items, rows: byId, types, duplicateIds } = mapTimelineItems(provider, dup, { legendType: (r: any) => r.label });
    expect(items.map(i => i.id)).toEqual(['a', 'b']);
    expect(items[0].content).toBe('A2');
    expect(byId.get('a')).toBe(dup[2]);
    expect(types.get('a')).toBe('A2');
    expect(duplicateIds).toEqual(['a']);
  });
});
