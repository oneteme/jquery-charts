import type { DataGroup, DataItem } from 'vis-timeline';
import { filterGroupsByItems, filterItemsByQuery } from './timeline-search';

interface Row { name: string; owner?: string }

const item = (id: number, content: string, extra: Partial<DataItem> = {}): DataItem =>
  ({ id, start: 0, content, ...extra }) as DataItem;

describe('filterItemsByQuery', () => {
  const items = [
    item(1, 'Build', { title: '<span>ok</span>' }),
    item(2, 'Tests', { title: '<b>build cache</b>' }),
    item(3, 'Deploy'),
  ];
  const rows = new Map<number, Row>([
    [1, { name: 'a', owner: 'alice' }],
    [2, { name: 'b', owner: 'bob' }],
    [3, { name: 'c' }],
  ]);

  it('renvoie tout sans requête', () => {
    expect(filterItemsByQuery(items, rows, '  ').length).toBe(3);
  });

  it('cherche dans content et title sans tenir compte de la casse', () => {
    expect(filterItemsByQuery(items, rows, 'BUILD').map(i => i.id)).toEqual([1, 2]);
  });

  it('ignore les balises HTML', () => {
    expect(filterItemsByQuery(items, rows, 'span')).toEqual([]);
  });

  it('ignore les accents et la casse', () => {
    const accented = [item(1, 'Écrêté'), item(2, 'Autre')];
    expect(filterItemsByQuery(accented, rows, 'ECRETE').map(i => i.id)).toEqual([1]);
    expect(filterItemsByQuery([item(1, 'ecrete')], rows, 'écrêté').length).toBe(1);
  });

  it('exige tous les termes, dans n\'importe quel champ', () => {
    expect(filterItemsByQuery(items, rows, 'tests cache').map(i => i.id)).toEqual([2]);
    expect(filterItemsByQuery(items, rows, 'build deploy')).toEqual([]);
    expect(filterItemsByQuery(items, rows, '  build   ok ').map(i => i.id)).toEqual([1]);
  });

  it('décode les entités HTML du texte', () => {
    const entities = [item(1, 'R&amp;D &eacute;quipe &#233;t&#xE9;'), item(2, '&lt;b&gt;')];
    expect(filterItemsByQuery(entities, rows, 'r&d').map(i => i.id)).toEqual([1]);
    expect(filterItemsByQuery(entities, rows, 'été').map(i => i.id)).toEqual([1]);
    expect(filterItemsByQuery(entities, rows, '<b>').map(i => i.id)).toEqual([2]);
  });

  it('cherche dans les champs de la ligne quand ils sont fournis', () => {
    const fields = ['owner', (r: Row) => r.name.toUpperCase()] as const;
    expect(filterItemsByQuery(items, rows, 'bob', fields).map(i => i.id)).toEqual([2]);
    expect(filterItemsByQuery(items, rows, 'c', fields).map(i => i.id)).toEqual([1, 3]);
    expect(filterItemsByQuery(items, rows, 'build', fields)).toEqual([]);
  });
});

describe('filterGroupsByItems', () => {
  const groups: DataGroup[] = [
    { id: 'root', content: 'Root', nestedGroups: ['a', 'b'] },
    { id: 'a', content: 'A' },
    { id: 'b', content: 'B' },
    { id: 'other', content: 'Other' },
  ];

  it('garde les groupes avec items et les parents de groupes conservés', () => {
    const kept = filterGroupsByItems(groups, [item(1, 'x', { group: 'a' })]);
    expect(kept.map(g => g.id)).toEqual(['root', 'a']);
    expect(kept[0].nestedGroups).toEqual(['a']);
  });

  it('ne garde rien sans item', () => {
    expect(filterGroupsByItems(groups, [])).toEqual([]);
  });

  it('ne modifie pas les groupes d\'origine', () => {
    filterGroupsByItems(groups, [item(1, 'x', { group: 'a' })]);
    expect(groups[0].nestedGroups).toEqual(['a', 'b']);
  });
});
