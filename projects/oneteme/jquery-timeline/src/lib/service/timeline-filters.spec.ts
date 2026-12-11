import { EMPTY_CATEGORY_KEY } from '@oneteme/jquery-organizer';
import { TimelineFilterDef } from '../model/jquery-timeline.model';
import {
  buildFilterPredicate, buildFilterSlices, filterItemsByRows, presetToSelection, resolveFilterDefs, sameSelection,
  sanitizeSelection, selectionToPreset,
} from './timeline-filters';

interface Row {
  kind?: string | null;
  owner?: string | null;
}

const kind: TimelineFilterDef<Row> = { key: 'type', label: 'Type', value: r => r.kind, keepEmpty: true };
const owner: TimelineFilterDef<Row> = { key: 'owner', label: 'Owner', value: r => r.owner };
const none = new Set<string>();

describe('resolveFilterDefs', () => {
  it('place le type de la légende en premier, puis organizer.filters sans doublon de clé', () => {
    const defs = resolveFilterDefs<Row>({
      legend: { type: r => r.kind, entries: [{ key: 'test', label: 'Tests' }, { key: 'build' }] },
      organizer: { filters: [owner, { ...owner, label: 'Doublon' }] },
    }, 'Type');
    expect(defs.map(d => d.key)).toEqual(['type', 'owner']);
    expect(defs[0].keepEmpty).toBeTrue();
    expect(defs[0].formatLabel!('test')).toBe('Tests');
    expect(['build', 'test', 'zzz'].sort(defs[0].compareKeys)).toEqual(['test', 'build', 'zzz']);
    expect(defs[1].label).toBe('Owner');
  });

  it('retourne une liste vide sans légende ni filtres', () => {
    expect(resolveFilterDefs({}, 'Type')).toEqual([]);
    expect(resolveFilterDefs(null, 'Type')).toEqual([]);
  });

  it('place le filtre de la légende à la position de l\'entrée organizer.filters de même clé', () => {
    const legendType = (r: Row) => r.kind;
    const defs = resolveFilterDefs<Row>({
      legend: { type: legendType },
      organizer: { filters: [owner, { key: 'type', label: 'Autre', value: () => 1 }] },
    }, 'Type');
    expect(defs.map(d => d.key)).toEqual(['owner', 'type']);
    expect(defs[1].value).toBe(legendType);
    expect(defs[1].keepEmpty).toBeTrue();
  });
});

describe('buildFilterSlices', () => {
  const rows: Row[] = [{ kind: 'b', owner: 'x' }, { kind: 'a' }, { kind: null }];

  it('construit une slice par filtre affiché', () => {
    const slices = buildFilterSlices([kind, owner], new Set(['owner']), rows);
    expect(slices.keys).toEqual(['type']);
    expect(slices.columns.map(c => c.key)).toEqual(['type']);
    expect(slices.configs[0].columnKey).toBe('type');
  });

  it('keepEmpty : catégories triées, sans catégorie « Vide »', () => {
    const categories = buildFilterSlices([kind], none, rows).configs[0].categories!;
    expect(categories.map(c => c.key)).toEqual(['a', 'b']);
    expect(categories.map(c => c.count)).toEqual([1, 1]);
  });
});

describe('buildFilterPredicate', () => {
  it('retourne null sans sélection active', () => {
    expect(buildFilterPredicate([kind], none, {})).toBeNull();
    expect(buildFilterPredicate([kind], none, { type: [] })).toBeNull();
  });

  it('combine les filtres en ET et les valeurs d\'un filtre en OU', () => {
    const pred = buildFilterPredicate([kind, owner], none, { type: ['a', 'b'], owner: ['x'] })!;
    expect(pred({ kind: 'a', owner: 'x' })).toBeTrue();
    expect(pred({ kind: 'b', owner: 'x' })).toBeTrue();
    expect(pred({ kind: 'c', owner: 'x' })).toBeFalse();
    expect(pred({ kind: 'a', owner: 'y' })).toBeFalse();
  });

  it('garde les lignes sans valeur avec keepEmpty, et les cible avec « Vide » sinon', () => {
    expect(buildFilterPredicate([kind], none, { type: ['a'] })!({ kind: null })).toBeTrue();
    const onlyEmpty = buildFilterPredicate([owner], none, { owner: [EMPTY_CATEGORY_KEY] })!;
    expect(onlyEmpty({ owner: '' })).toBeTrue();
    expect(onlyEmpty({ owner: 'x' })).toBeFalse();
    expect(buildFilterPredicate([owner], none, { owner: ['x'] })!({ owner: null })).toBeFalse();
  });

  it('ignore les filtres masqués', () => {
    expect(buildFilterPredicate([owner], new Set(['owner']), { owner: ['x'] })).toBeNull();
  });
});

describe('filterItemsByRows', () => {
  const items: any[] = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const rows = new Map<number, Row>([[1, { kind: 'a' }], [2, { kind: 'b' }]]);

  it('filtre sur la ligne source et garde les items sans ligne', () => {
    expect(filterItemsByRows(items, rows, r => r.kind === 'a').map(i => i.id)).toEqual([1, 3]);
    expect(filterItemsByRows(items, rows, null).length).toBe(3);
  });
});

describe('sélection', () => {
  it('convertit sélection et présélection du panneau', () => {
    const keys = ['type', 'owner'];
    expect(selectionToPreset(keys, { owner: ['x'] })).toEqual([[], ['x']]);
    expect(presetToSelection(keys, [['a'], []])).toEqual({ type: ['a'] });
  });

  it('nettoie une sélection invalide', () => {
    expect(sanitizeSelection({ type: ['a', 1], owner: ['x'], inconnu: ['z'], x: 'a' }, [kind, owner], new Set(['owner'])))
      .toEqual({ type: ['a'] });
    expect(sanitizeSelection(null, [kind], none)).toEqual({});
  });

  it('compare deux sélections sans tenir compte de l\'ordre des valeurs', () => {
    expect(sameSelection({ a: ['1', '2'] }, { a: ['2', '1'] })).toBeTrue();
    expect(sameSelection({ a: ['1'] }, { a: ['2'] })).toBeFalse();
    expect(sameSelection({ a: ['1'] }, {})).toBeFalse();
  });
});
