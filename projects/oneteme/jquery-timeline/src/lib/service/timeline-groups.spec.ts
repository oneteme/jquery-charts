import { applyGroupBy, buildGroupsFromItems, buildTimelineGroups, UNGROUPED_ID, unstackItems, withGroupTitles } from './timeline-groups';

describe('unstackItems', () => {
  it('crée une lane par item dans l\'ordre des débuts, sans toucher aux items sans groupe', () => {
    const items: any[] = [
      { id: 1, start: 300, content: 'c', group: 'EXECUTE' },
      { id: 2, start: 100, content: 'a', group: 'EXECUTE' },
      { id: 3, start: 200, content: 'b', group: UNGROUPED_ID },
      { id: 4, start: 0, content: 'fond', type: 'background' },
    ];
    const rows = new Map(items.map(item => [item.id, item]));

    const result = unstackItems(items, rows, { groupLabel: value => `[${value}]` }, 'Non renseigné');

    expect(result.groups.map(g => g.content)).toEqual(['[EXECUTE]', 'Non renseigné', '[EXECUTE]']);
    expect(result.groups.map(g => g.id)).toEqual([result.items[1].group, result.items[2].group, result.items[0].group] as any);
    expect(result.items[3]).toBe(items[3]);
    expect(items[0].group).toBe('EXECUTE');
  });
});

describe('applyGroupBy', () => {
  const provider: any = { id: () => 1, start: () => 0, group: () => 'ignored' };

  it('place les items sans groupe dans la lane « ? »', () => {
    const grouped = applyGroupBy(provider, { group: row => (row as any).owner });
    expect(grouped.group!({ owner: 'Bob' }, 0)).toBe('Bob');
    expect(grouped.group!({ owner: null }, 0)).toBe(UNGROUPED_ID);
    expect(grouped.group!({ owner: '' }, 0)).toBe('');
  });

  it('laisse les items de fond sans groupe', () => {
    const grouped = applyGroupBy({ ...provider, type: () => 'background' }, { group: () => undefined });
    expect(grouped.group!({}, 0)).toBeUndefined();
  });
});

describe('buildGroupsFromItems', () => {
  const items: any[] = [
    { id: 1, start: 0, content: 'a', group: 'b' },
    { id: 2, start: 0, content: 'b', group: 'a' },
    { id: 3, start: 0, content: 'c', group: 'b' },
    { id: 4, start: 0, content: 'd' },
  ];
  const rows = new Map<number, { owner: string }>([[1, { owner: 'Bob' }], [2, { owner: 'Alice' }], [3, { owner: 'Bob' }], [4, { owner: '-' }]]);

  it('place la lane des items sans groupe en dernier avec le libellé de repli', () => {
    const withFallback = [...items, { id: 5, start: 0, content: 'e', group: UNGROUPED_ID }];
    const groups = buildGroupsFromItems(withFallback, rows, {}, 'Non renseigné');
    expect(groups.map(g => g.content)).toEqual(['a', 'b', 'Non renseigné']);
    expect(groups[2].id).toBe(UNGROUPED_ID);
  });

  it('crée une lane par valeur distincte, triée par libellé, sans lane pour les items sans groupe', () => {
    expect(buildGroupsFromItems(items, rows, {})).toEqual([{ id: 'a', content: 'a' }, { id: 'b', content: 'b' }]);
  });

  it('nomme les lanes avec groupLabel', () => {
    const groups = buildGroupsFromItems(items, rows, { groupLabel: (_, row) => row.owner });
    expect(groups).toEqual([{ id: 'a', content: 'Alice' }, { id: 'b', content: 'Bob' }]);
  });

  it('trie les lanes avec sortGroups, en gardant la lane sans groupe en dernier', () => {
    const timed: any[] = [
      { id: 1, start: 100, content: 'x', group: 'a' },
      { id: 2, start: 300, content: 'y', group: 'b' },
      { id: 3, start: 50, content: 'z', group: 'a' },
      { id: 4, start: 999, content: 'u', group: UNGROUPED_ID },
    ];
    const groups = buildGroupsFromItems(timed, new Map(), { sortGroups: (a, b) => b.latestStart - a.latestStart });
    expect(groups.map(g => g.id)).toEqual(['b', 'a', UNGROUPED_ID]);
  });
});

describe('withGroupTitles', () => {
  it('reprend le libellé texte en titre, sans écraser un titre explicite ni copier un libellé HTML', () => {
    const groups = withGroupTitles([
      { id: 'a', content: 'fr.enedis.Service.method()' },
      { id: 'b', content: 'Explicite', title: 'Titre' },
      { id: 'c', content: '<b>Gras</b>' },
    ]);
    expect(groups.map(g => g.title)).toEqual(['fr.enedis.Service.method()', 'Titre', undefined]);
  });
});

describe('buildTimelineGroups', () => {
  it('reste plat sans hiérarchie', () => {
    const groups = buildTimelineGroups([{ id: 'a', content: 'A' }, { id: 'b', content: 'B' }]);
    expect(groups).toEqual([{ id: 'a', content: 'A' }, { id: 'b', content: 'B' }]);
  });

  it('renseigne nestedGroups et treeLevel à partir de parent', () => {
    const groups = buildTimelineGroups([
      { id: 'root', content: 'Root' },
      { id: 'c1', content: 'C1', parent: 'root' },
      { id: 'c2', content: 'C2', parent: 'root' },
      { id: 'leaf', content: 'Leaf', parent: 'c1' },
    ]);
    const byId = Object.fromEntries(groups.map(g => [g.id, g]));
    expect(byId['root'].nestedGroups).toEqual(['c1', 'c2']);
    expect(byId['c1'].nestedGroups).toEqual(['leaf']);
    expect([byId['root'].treeLevel, byId['c1'].treeLevel, byId['leaf'].treeLevel]).toEqual([1, 2, 3]);
    expect(Object.keys(byId['c1'])).not.toContain('parent');
  });

  it('ignore un parent inconnu ou cyclique et respecte les valeurs explicites', () => {
    const groups = buildTimelineGroups([
      { id: 'a', content: 'A', parent: 'missing' },
      { id: 'b', content: 'B', parent: 'c' },
      { id: 'c', content: 'C', parent: 'b', treeLevel: 7 },
    ]);
    expect(groups[0].nestedGroups).toBeUndefined();
    expect(groups[2].treeLevel).toBe(7);
  });
});
