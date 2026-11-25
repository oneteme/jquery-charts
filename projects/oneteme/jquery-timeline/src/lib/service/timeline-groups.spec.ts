import { buildTimelineGroups } from './timeline-groups';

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
