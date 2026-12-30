import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { SlicePanelComponent } from '@oneteme/jquery-organizer';
import { TableComponent } from './table.component';
import { TableColumnProvider, TableProvider } from '../jquery-table.model';
import { JqtCellDefDirective } from '../directive/jqt-cell-def.directive';

interface Row { id: number; name: string; team: string; status: string; score: number; when: Date }

@Component({
  standalone: true,
  imports: [TableComponent],
  template: `<jquery-table [config]="config" [data]="data" [isLoading]="loading"
    (rowSelected)="selected.push($event)" (sortChange)="sorts.push($event)" (pageChange)="pages.push($event)"
    (searchChange)="searches.push($event)" (groupByChange)="groups.push($event)" (columnsChange)="columns.push($event)"></jquery-table>`,
})
class HostComponent {
  config!: TableProvider<Row>;
  data: Row[] = [];
  loading = false;
  selected: Row[] = [];
  sorts: unknown[] = [];
  pages: unknown[] = [];
  searches: string[] = [];
  groups: Array<string | null> = [];
  columns: string[][] = [];
}

const TEAMS = ['Alpha', 'Beta', 'Gamma'];
function makeRows(count = 12): Row[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: `item-${String(i + 1).padStart(2, '0')}`,
    team: TEAMS[i % 3],
    status: i % 2 === 0 ? 'OK' : 'KO',
    score: [5, 50, 500, 7, 70, 700, 9, 90, 900, 1, 10, 100][i % 12] + Math.floor(i / 12),
    when: new Date(2026, 0, 31 - i),
  }));
}

function rowsByTeam(counts: Record<string, number>): Row[] {
  let id = 0;
  return Object.entries(counts).flatMap(([team, n]) =>
    Array.from({ length: n }, () => ({ id: ++id, name: `${team}-${id}`, team, status: 'OK', score: 1, when: new Date(2026, 0, 1) })));
}

const baseColumns = (): TableColumnProvider<Row>[] => [
  { key: 'name', header: 'Nom' },
  { key: 'team', header: 'Équipe' },
  { key: 'status', header: 'Statut' },
  { key: 'score', header: 'Score', optional: true },
  { key: 'when', header: 'Date', optional: true },
];

function setup(options: { data?: Row[]; config?: Partial<TableProvider<Row>>; columns?: TableColumnProvider<Row>[] } = {}) {
  const fixture: ComponentFixture<HostComponent> = TestBed.createComponent(HostComponent);
  const host = fixture.componentInstance;
  host.config = {
    columns: options.columns ?? baseColumns(),
    view: { enabled: true, enableColumnRemoval: true, enableColumnDragDrop: true },
    search: { enabled: true },
    pagination: { enabled: true, pageSize: 5, pageSizeOptions: [5, 10], pageSizeOptionsGroupBy: [2, 5] },
    preferences: { enabled: true, tableId: 'spec-table' },
    ...options.config,
  };
  host.data = options.data ?? makeRows();
  fixture.detectChanges();

  const table = (): TableComponent<Row> => fixture.debugElement.query(By.directive(TableComponent)).componentInstance;
  const root = (): HTMLElement => fixture.nativeElement;
  const settle = async () => {
    for (let round = 0; round < 4; round++) {
      fixture.detectChanges();
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const cells = (key: string) => Array.from(root().querySelectorAll(`td.mat-column-${key}`)).map(td => (td.textContent ?? '').trim());
  const count = (selector: string) => root().querySelectorAll(selector).length;
  const search = (query: string) => { table().searchQuery = query; table().onSearchChange(); };
  const sortBy = (id: string, times = 1) => { for (let i = 0; i < times; i++) table().sort!.sort({ id, start: 'asc', disableClear: false }); };
  const groupLabels = () => Array.from(root().querySelectorAll('.group-header-row .group-key-label')).map(e => (e.textContent ?? '').trim());
  const columnKeys = () => table().renderedColumns.slice();
  // Les largeurs en % dépendent d'un ResizeObserver, qui ne se déclenche qu'à la frame suivante.
  const settleMeasured = async () => {
    await settle();
    for (let i = 0; i < 50 && table()['_tableViewportWidth'] === null; i++) {
      await new Promise(resolve => setTimeout(resolve, 20));
      await settle();
    }
  };
  return { fixture, host, table, root, settle, settleMeasured, cells, count, search, sortBy, groupLabels, columnKeys };
}

describe('TableComponent', () => {
  beforeEach(() => {
    localStorage.removeItem('jqt_prefs_spec-table');
    TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideNoopAnimations()] });
  });
  afterEach(() => localStorage.removeItem('jqt_prefs_spec-table'));

  describe('rendu et pagination', () => {
    it('affiche les colonnes de base et la première page', async () => {
      const t = setup();
      await t.settle();

      expect(t.columnKeys()).toEqual(['name', 'team', 'status']);
      expect(t.cells('name')).toEqual(['item-01', 'item-02', 'item-03', 'item-04', 'item-05']);
      expect(t.root().querySelector('.mat-mdc-paginator-range-label')?.textContent?.trim()).toBe('1 – 5 sur 12');
    });

    it('change de page et émet pageChange', async () => {
      const t = setup();
      await t.settle();

      t.table().paginator!.nextPage();
      await t.settle();
      expect(t.cells('name')[0]).toBe('item-06');
      expect(t.host.pages).toEqual([{ pageIndex: 1, pageSize: 5 }]);

      t.table().paginator!.lastPage();
      await t.settle();
      expect(t.cells('name')).toEqual(['item-11', 'item-12']);
    });

    it('conserve un index de page valide quand le nombre de lignes diminue', async () => {
      const t = setup();
      await t.settle();
      t.table().paginator!.lastPage();
      await t.settle();

      t.host.data = makeRows(6);
      await t.settle();
      expect(t.cells('name')).toEqual(['item-06']);
    });

    it('affiche l\'état vide, personnalisable, et l\'état de chargement', async () => {
      const empty = setup({ data: [], config: { labels: { empty: 'Rien du tout', loading: 'Patientez' } } });
      await empty.settle();
      expect(empty.root().querySelector('.table-body-overlay-text')?.textContent).toContain('Rien du tout');

      empty.host.loading = true;
      await empty.settle();
      expect(empty.root().querySelector('.table-body-overlay-text')?.textContent).toContain('Patientez');
    });

    it('construit les colonnes depuis la première ligne sans configuration de colonnes', async () => {
      const t = setup({ columns: undefined, config: { columns: undefined }, data: [{ id: 1, name: 'x', team: 'T', status: 'OK', score: 1, when: new Date() }] });
      await t.settle();
      expect(t.columnKeys()).toEqual(['id', 'name', 'team', 'status', 'score', 'when']);
    });

    it('ne duplique pas les lignes quand les données sont remplacées', async () => {
      const t = setup();
      await t.settle();
      t.host.data = makeRows(3);
      await t.settle();
      expect(t.cells('name')).toEqual(['item-01', 'item-02', 'item-03']);
    });
  });

  describe('recherche', () => {
    it('filtre sur toutes les colonnes sans tenir compte de la casse et émet searchChange', async () => {
      const t = setup();
      await t.settle();

      t.search('GAMMA');
      await t.settle();
      expect(t.cells('team')).toEqual(['Gamma', 'Gamma', 'Gamma', 'Gamma']);
      expect(t.host.searches.at(-1)).toBe('GAMMA');
      expect(t.root().querySelector('.search-count')?.textContent?.trim()).toBe('4 / 12');
    });

    it('n\'émet pas searchChange à l\'initialisation sans requête initiale', async () => {
      const t = setup();
      await t.settle();
      expect(t.host.searches).toEqual([]);
    });

    it('revient à la première page', async () => {
      const t = setup();
      await t.settle();
      t.table().paginator!.nextPage();
      await t.settle();

      t.search('item');
      await t.settle();
      expect(t.table().paginator!.pageIndex).toBe(0);
    });

    it('restreint la recherche aux colonnes searchColumns', async () => {
      const t = setup({ config: { search: { enabled: true, searchColumns: ['name'] } } });
      await t.settle();

      t.search('gamma');
      await t.settle();
      expect(t.cells('name')).toEqual([]);
      t.search('item-03');
      await t.settle();
      expect(t.cells('name')).toEqual(['item-03']);
    });

    it('applique searchValue et value personnalisés', async () => {
      const t = setup({
        columns: [
          { key: 'name', header: 'Nom' },
          { key: 'score', header: 'Score', value: row => `${row.score} pts`, searchValue: row => `points:${row.score}` },
        ],
      });
      await t.settle();
      t.search('points:500');
      await t.settle();
      expect(t.cells('score')).toEqual(['500 pts']);
    });

    it('applique initialQuery au premier affichage et un clearSearchInput qui change efface la recherche', async () => {
      const t = setup({ config: { search: { enabled: true, initialQuery: 'beta' }, clearSearchInput: 'a' } });
      await t.settle();
      expect(t.table().searchQuery).toBe('beta');
      expect(t.cells('team').every(v => v === 'Beta')).toBeTrue();

      t.host.config = { ...t.host.config, clearSearchInput: 'b', search: { enabled: true, initialQuery: 'beta' } };
      await t.settle();
      expect(t.table().searchQuery).toBe('');
      expect(t.cells('name').length).toBe(5);
    });

    it('le bouton de recherche vide la recherche', async () => {
      const t = setup();
      await t.settle();
      t.search('beta');
      await t.settle();

      (t.root().querySelector('.search-clear-btn') as HTMLButtonElement).click();
      await t.settle();
      expect(t.table().searchQuery).toBe('');
      expect(t.cells('name').length).toBe(5);
    });

    describe('syntaxe et pertinence', () => {
      it('exige tous les mots, dans n\'importe quelles colonnes', async () => {
        const t = setup({ config: { pagination: { enabled: true, pageSize: 20, pageSizeOptions: [20] } } });
        await t.settle();
        t.search('alpha ko');
        await t.settle();
        expect(t.cells('name')).toEqual(['item-04', 'item-10']);
      });

      it('ignore les accents et la casse', async () => {
        const rows = makeRows(3).map((r, i) => i === 1 ? { ...r, name: 'Résumé annuel' } : r);
        const t = setup({ data: rows });
        await t.settle();
        t.search('RESUME');
        await t.settle();
        expect(t.cells('name')).toEqual(['Résumé annuel']);
        t.search('résumé');
        await t.settle();
        expect(t.cells('name')).toEqual(['Résumé annuel']);
      });

      it('cherche une expression exacte entre guillemets', async () => {
        const rows = makeRows(3).map((r, i) => ({ ...r, name: ['get users', 'users get', 'get'][i] }));
        const t = setup({ data: rows });
        await t.settle();
        t.search('"get users"');
        await t.settle();
        expect(t.cells('name')).toEqual(['get users']);
        t.search('get users');
        await t.settle();
        expect(t.cells('name')).toEqual(['get users', 'users get']);
      });

      it('exclut les lignes contenant un mot précédé de -', async () => {
        const t = setup({ config: { pagination: { enabled: true, pageSize: 20, pageSizeOptions: [20] } } });
        await t.settle();
        t.search('alpha --ko');
        await t.settle();
        expect(t.cells('status').every(v => v === 'OK')).toBeTrue();
        expect(t.cells('team').every(v => v === 'Alpha')).toBeTrue();
        expect(t.cells('name').length).toBe(2);
      });

      it('limite un critère à une colonne par clé ou par libellé', async () => {
        const t = setup({ config: { pagination: { enabled: true, pageSize: 20, pageSizeOptions: [20] } } });
        await t.settle();
        t.search('statut:ko');
        await t.settle();
        expect(t.cells('status').every(v => v === 'KO')).toBeTrue();
        expect(t.cells('name').length).toBe(6);
        t.search('team:"alpha" --statut:ko');
        await t.settle();
        expect(t.cells('name')).toEqual(['item-01', 'item-07']);
      });

      it('cherche les cellules vides avec N/A ou colonne:""', async () => {
        const rows = makeRows(4).map((r, i) => i === 1 ? { ...r, team: '' } : i === 2 ? { ...r, team: null as unknown as string } : r);
        const t = setup({ data: rows });
        await t.settle();
        for (const query of ['N/A', 'équipe:""', 'team:n/a']) {
          t.search(query);
          await t.settle();
          expect(t.cells('name')).withContext(query).toEqual(['item-02', 'item-03']);
        }
        t.search('--équipe:""');
        await t.settle();
        expect(t.cells('name')).toEqual(['item-01', 'item-04']);
        t.search('"n/a"');
        await t.settle();
        expect(t.cells('name')).toEqual([]);
      });

      it('cherche null et vide comme du texte par défaut, sans les traiter comme cellules vides', async () => {
        const rows = makeRows(3).map((r, i) => i === 1 ? { ...r, team: 'null' } : i === 2 ? { ...r, team: '' } : r);
        const t = setup({ data: rows });
        await t.settle();
        t.search('null');
        await t.settle();
        expect(t.cells('name')).toEqual(['item-02']);
        t.search('vide');
        await t.settle();
        expect(t.cells('name')).toEqual([]);
      });

      it('garde le texte tel quel quand le préfixe n\'est pas une colonne, et ignore un colonne: encore vide', async () => {
        const rows = makeRows(3).map((r, i) => i === 0 ? { ...r, name: 'à 17:54' } : r);
        const t = setup({ data: rows });
        await t.settle();
        t.search('17:54');
        await t.settle();
        expect(t.cells('name')).toEqual(['à 17:54']);
        t.search('team:');
        await t.settle();
        expect(t.cells('name').length).toBe(3);
      });
    });

    describe('retour visuel', () => {
      const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const highlighted = () => Array.from((CSS as any).highlights.get('jqt-search') ?? [], (range: Range) => range.toString());

      it('affiche « résultats / total » seulement pendant une recherche', async () => {
        const t = setup();
        await t.settle();
        expect(t.root().querySelector('.search-count')?.textContent?.trim()).toBe('12');
        expect(t.count('.search-count-total')).toBe(0);
        t.search('beta');
        await t.settle();
        expect(t.root().querySelector('.search-count')?.textContent?.trim()).toBe('4 / 12');
      });

      it('propose d\'effacer la recherche quand elle ne trouve rien', async () => {
        const t = setup();
        await t.settle();
        t.search('introuvable');
        await t.settle();
        const overlay = t.root().querySelector('.table-body-overlay')!;
        expect(overlay.textContent).toContain('Aucun résultat pour « introuvable »');
        (overlay.querySelector('.table-body-overlay-action') as HTMLButtonElement).click();
        await t.settle();
        expect(t.table().searchQuery).toBe('');
        expect(t.count('.table-body-overlay')).toBe(0);
      });

      it('garde le message « aucune donnée » quand il n\'y a aucune ligne même avec une recherche', async () => {
        const t = setup({ data: [] });
        await t.settle();
        t.search('x');
        await t.settle();
        expect(t.count('.table-body-overlay-action')).toBe(0);
        expect(t.root().querySelector('.table-body-overlay')?.textContent).toContain('Aucune donnée');
      });

      it('signale les colonnes lazy non chargées, ignorées par la recherche', async () => {
        const columns = [{ key: 'name', header: 'Nom' }, { key: 'rank', header: 'Rang', value: (row: Row) => row.id, lazy: true }] as TableColumnProvider<Row>[];
        const t = setup({ columns });
        await t.settle();
        expect(t.table().searchPendingLazyColumns).toEqual([]);
        expect(t.count('.search-lazy-hint')).toBe(0);
        t.search('item');
        await t.settle();
        expect(t.table().searchPendingLazyColumns).toEqual(['Rang']);
        expect(t.root().querySelector('.search-lazy-hint')?.getAttribute('title')).toContain('Rang');
      });

      it('met en surbrillance les termes trouvés, sans accents ni casse, et retire la surbrillance à l\'effacement', async () => {
        const rows = makeRows(3).map((r, i) => i === 0 ? { ...r, name: 'Résumé' } : r);
        const t = setup({ data: rows });
        await t.settle();
        t.search('resum');
        await t.settle();
        await nextFrame();
        expect(highlighted()).toEqual(['Résum']);
        t.search('');
        await t.settle();
        await nextFrame();
        expect(highlighted()).toEqual([]);
      });

      it('ne surligne un critère de colonne que dans cette colonne et jamais un critère exclu', async () => {
        const t = setup({ config: { pagination: { enabled: true, pageSize: 20, pageSizeOptions: [20] } } });
        await t.settle();
        t.search('team:alpha --item-01');
        await t.settle();
        await nextFrame();
        expect(highlighted().length).toBeGreaterThan(0);
        expect(highlighted().every(text => text === 'Alpha')).toBeTrue();
      });

      it('retire ses plages à la destruction du tableau', async () => {
        const t = setup();
        await t.settle();
        t.search('alpha');
        await t.settle();
        await nextFrame();
        expect(highlighted().length).toBeGreaterThan(0);
        t.fixture.destroy();
        expect(highlighted()).toEqual([]);
      });
    });
  });

  describe('tri', () => {
    it('trie les nombres numériquement, pas comme du texte', async () => {
      const t = setup({ config: { pagination: { enabled: true, pageSize: 20, pageSizeOptions: [20] } } });
      await t.settle();
      t.table().onColumnVisibilityChange(t.host.config.columns![3], true);
      await t.settle();

      t.sortBy('score');
      await t.settle();
      const scores = t.cells('score').map(Number);
      expect(scores).toEqual([...scores].sort((a, b) => a - b));

      t.sortBy('score');
      await t.settle();
      expect(t.cells('score').map(Number)).toEqual([...scores].sort((a, b) => b - a));
    });

    it('trie le texte sans tenir compte de la casse et émet sortChange', async () => {
      const t = setup({ data: [{ ...makeRows(1)[0], name: 'bravo' }, { ...makeRows(2)[1], name: 'Alpha' }, { ...makeRows(3)[2], name: 'charlie' }] });
      await t.settle();

      t.sortBy('name');
      await t.settle();
      expect(t.cells('name')).toEqual(['Alpha', 'bravo', 'charlie']);
      expect(t.host.sorts.at(-1)).toEqual({ active: 'name', direction: 'asc' });
    });

    it('applique defaultSort au premier affichage sans émettre de tri utilisateur', async () => {
      const t = setup({ config: { defaultSort: { active: 'name', direction: 'desc' } } });
      await t.settle();
      expect(t.cells('name')[0]).toBe('item-12');
    });

    it('utilise sortValue pour trier une colonne formatée', async () => {
      const t = setup({
        data: makeRows(4),
        columns: [
          { key: 'name', header: 'Nom' },
          { key: 'score', header: 'Score', value: row => `${row.score} pts`, sortValue: row => row.score },
        ],
      });
      await t.settle();
      t.sortBy('score');
      await t.settle();
      const scores = t.cells('score').map(v => Number.parseInt(v, 10));
      expect(scores).toEqual([...scores].sort((a, b) => a - b));
    });

    it('trie les dates chronologiquement', async () => {
      const t = setup({ data: makeRows(5), config: { pagination: { enabled: true, pageSize: 20, pageSizeOptions: [20] } } });
      await t.settle();
      t.sortBy('when');
      await t.settle();
      expect(t.cells('name')).toEqual(['item-05', 'item-04', 'item-03', 'item-02', 'item-01']);
    });

    it('trie les accents selon l\'ordre alphabétique français', async () => {
      const t = setup({ data: [{ ...makeRows(1)[0], name: 'Zoé' }, { ...makeRows(2)[1], name: 'Émile' }, { ...makeRows(3)[2], name: 'Anna' }] });
      await t.settle();
      t.sortBy('name');
      await t.settle();
      expect(t.cells('name')).toEqual(['Anna', 'Émile', 'Zoé']);
    });

    it('évalue sortValue au plus une fois par ligne', async () => {
      const sortValue = jasmine.createSpy('sortValue').and.callFake((row: Row) => row.score);
      const data = makeRows(200);
      const t = setup({ data, columns: [{ key: 'name', header: 'Nom' }, { key: 'score', header: 'Score', sortValue }], config: { pagination: { enabled: true, pageSize: 20, pageSizeOptions: [20] } } });
      await t.settle();
      sortValue.calls.reset();

      t.sortBy('score');
      await t.settle();
      expect(sortValue.calls.count()).toBeLessThanOrEqual(data.length * 2);
    });
  });

  describe('Group by', () => {
    it('regroupe, trie les groupes, replie par défaut et affiche les effectifs', async () => {
      const t = setup();
      await t.settle();

      t.table().onGroupByChange('team');
      await t.settle();
      expect(t.groupLabels()).toEqual(['Alpha', 'Beta', 'Gamma']);
      expect(Array.from(t.root().querySelectorAll('.group-count-badge')).map(b => b.textContent?.trim())).toEqual(['4', '4', '4']);
      expect(t.cells('name').length).toBe(0);
      expect(t.host.groups).toEqual(['team']);
    });

    it('ouvre un groupe à la fois, avec pagination interne', async () => {
      const t = setup();
      await t.settle();
      t.table().onGroupByChange('team');
      await t.settle();

      (t.root().querySelector('tr.group-header-row') as HTMLElement).click();
      await t.settle();
      expect(t.cells('team')).toEqual(['Alpha', 'Alpha']);

      t.table().groupPageForward('Alpha', 4);
      await t.settle();
      expect(t.cells('name')).toEqual(['item-07', 'item-10']);

      (t.root().querySelectorAll('tr.group-header-row')[1] as HTMLElement).click();
      await t.settle();
      expect(t.cells('team').every(v => v === 'Beta')).toBeTrue();
    });

    it('inverse l\'ordre des groupes et revient au tableau normal', async () => {
      const t = setup();
      await t.settle();
      t.table().onGroupByChange('team');
      await t.settle();

      t.table().onGroupSortToggle('desc');
      await t.settle();
      expect(t.groupLabels()).toEqual(['Gamma', 'Beta', 'Alpha']);

      t.table().onGroupByChange(null);
      await t.settle();
      expect(t.groupLabels()).toEqual([]);
      expect(t.cells('name').length).toBe(5);
      expect(t.host.groups).toEqual(['team', null]);
    });

    it('trie les groupes par volume, le plus grand d\'abord, puis départage par ordre alphabétique', async () => {
      const t = setup({ data: rowsByTeam({ Alpha: 1, Beta: 3, Gamma: 3, Delta: 2 }) });
      await t.settle();
      t.table().onGroupByChange('team');
      await t.settle();
      expect(t.groupLabels()).toEqual(['Alpha', 'Beta', 'Delta', 'Gamma']);

      t.table().onGroupSortByChange('count');
      await t.settle();
      expect(t.groupLabels()).toEqual(['Beta', 'Gamma', 'Delta', 'Alpha']);

      t.table().onGroupSortToggle('asc');
      await t.settle();
      expect(t.groupLabels()).toEqual(['Alpha', 'Delta', 'Beta', 'Gamma']);

      t.table().onGroupSortByChange('key');
      await t.settle();
      expect(t.table().groupSortOrder).toBe('asc');
      expect(t.groupLabels()).toEqual(['Alpha', 'Beta', 'Delta', 'Gamma']);
    });

    it('applique defaultGroupBy et ne le réapplique pas quand les données changent', async () => {
      const t = setup({ config: { defaultGroupBy: 'status' } });
      await t.settle();
      expect(t.groupLabels()).toEqual(['KO', 'OK']);

      t.table().onGroupByChange(null);
      t.host.data = makeRows(8);
      await t.settle();
      expect(t.groupLabels()).toEqual([]);
    });

    it('respecte la recherche en mode groupé', async () => {
      const t = setup();
      await t.settle();
      t.table().onGroupByChange('team');
      t.search('alpha');
      await t.settle();
      expect(t.groupLabels()).toEqual(['Alpha']);
    });

    it('regroupe sur la valeur affichée, trie les groupes numériquement et libelle le groupe vide', async () => {
      const rows = [
        { id: 1, name: 'a', team: 'lot 10', status: 'OK', score: 1, when: new Date(2026, 0, 1) },
        { id: 2, name: 'b', team: 'lot 2', status: 'OK', score: 2, when: new Date(2026, 0, 2) },
        { id: 3, name: 'c', team: '', status: 'OK', score: 3, when: new Date(2026, 0, 3) },
        { id: 4, name: 'd', team: 'lot 2', status: 'OK', score: 4, when: new Date(2026, 0, 4) },
      ] as Row[];
      const columns: TableColumnProvider<Row>[] = [
        { key: 'name', header: 'Nom' },
        { key: 'team', header: 'Équipe', value: r => r.team, sortValue: r => 1000 + r.id },
      ];
      const t = setup({ data: rows, columns });
      await t.settle();
      t.table().onGroupByChange('team');
      await t.settle();
      expect(t.groupLabels()).toEqual(['(vide)', 'lot 2', 'lot 10']);
      expect(t.count('.group-key-empty')).toBe(1);
    });

    it('protège le navigateur quand le nombre de groupes est trop élevé', async () => {
      const t = setup({ data: makeRows(600).map((r, i) => ({ ...r, team: `team-${i}` })) });
      await t.settle();
      t.table().onGroupByChange('team');
      await t.settle();
      expect(t.count('.group-header-too-many')).toBe(1);
    });

    it('ne recalcule pas les groupes quand seul l\'ordre ou la taille de page des groupes change', async () => {
      let teamReads = 0;
      const columns: TableColumnProvider<Row>[] = baseColumns().map(c => c.key === 'team' ? { ...c, value: (r: Row) => { teamReads++; return r.team; } } : c);
      const t = setup({ columns });
      await t.settle();
      t.table().onGroupByChange('team');
      await t.settle();
      const afterGrouping = teamReads;
      expect(afterGrouping).toBeGreaterThanOrEqual(12);

      t.table().onGroupSortToggle('desc');
      await t.settle();
      t.table().onGroupSortByChange('count');
      await t.settle();
      t.table().onGroupPageSizeChange(5);
      await t.settle();
      expect(t.groupLabels()).toEqual(['Alpha', 'Beta', 'Gamma']);
      expect(teamReads).toBe(afterGrouping);

      t.host.data = makeRows(6);
      await t.settle();
      expect(teamReads).toBeGreaterThan(afterGrouping);
      expect(Array.from(t.root().querySelectorAll('.group-count-badge')).map(b => b.textContent?.trim())).toEqual(['2', '2', '2']);
    });

    it('ne trie que les groupes ouverts, une seule fois, et refait le tri quand il change', async () => {
      let sortReads = 0;
      const columns: TableColumnProvider<Row>[] = [
        { key: 'name', header: 'Nom' },
        { key: 'team', header: 'Équipe' },
        { key: 'score', header: 'Score', sortValue: (r: Row) => { sortReads++; return r.score; } },
      ];
      const t = setup({ columns });
      await t.settle();
      t.table().onGroupByChange('team');
      await t.settle();

      t.sortBy('score');
      await t.settle();
      expect(sortReads).toBe(0);

      (t.root().querySelector('tr.group-header-row') as HTMLElement).click();
      await t.settle();
      expect(t.cells('name')).toEqual(['item-10', 'item-01']);
      expect(sortReads).toBe(4);

      (t.root().querySelectorAll('tr.group-header-row')[1] as HTMLElement).click();
      await t.settle();
      (t.root().querySelector('tr.group-header-row') as HTMLElement).click();
      await t.settle();
      expect(t.cells('name')).toEqual(['item-10', 'item-01']);
      expect(sortReads).toBe(8);

      t.sortBy('score');
      await t.settle();
      expect(t.cells('name')).toEqual(['item-07', 'item-04']);
    });
  });

  describe('Slice by', () => {
    const sliceConfig = (): Partial<TableProvider<Row>> => ({
      slices: [{ title: 'Statut', columnKey: 'status', hidden: false }, { title: 'Équipe', columnKey: 'team' }],
    });
    const pick = async (t: ReturnType<typeof setup>, sliceIndex: number, label: string) => {
      const panel = t.fixture.debugElement.query(By.directive(SlicePanelComponent)).componentInstance as SlicePanelComponent<Row>;
      panel.onSliceCategorySelected(sliceIndex, label);
      await t.settle();
    };

    it('filtre les lignes avec le panneau de slices et met à jour le compteur', async () => {
      const t = setup({ config: sliceConfig() });
      await t.settle();

      await pick(t, 0, 'OK');
      expect(t.root().querySelector('.search-count')?.textContent?.trim()).toBe('6');
      expect(t.cells('status').every(v => v === 'OK')).toBeTrue();
    });

    it('combine slices et recherche', async () => {
      const t = setup({ config: sliceConfig() });
      await t.settle();
      await pick(t, 0, 'OK');
      t.search('alpha');
      await t.settle();
      expect(t.root().querySelector('.search-count')?.textContent?.trim()).toBe('2 / 6');
    });

    it('ajoute et retire un slice dynamique depuis une colonne', async () => {
      const t = setup({ config: { slices: [{ title: 'Statut', columnKey: 'status' }] } });
      await t.settle();

      const team = t.host.config.columns![1];
      t.table().toggleDynamicSlice(team);
      await t.settle();
      expect(t.table().isDynamicSliceActive('team')).toBeTrue();

      t.table().toggleDynamicSlice(team);
      await t.settle();
      expect(t.table().isDynamicSliceActive('team')).toBeFalse();
    });

    it('masquer un slice conserve les filtres des autres slices', async () => {
      const t = setup({ config: sliceConfig() });
      await t.settle();
      await pick(t, 0, 'OK');

      t.table().toggleStaticSlice('team');
      await t.settle();
      expect(t.cells('status').every(v => v === 'OK')).toBeTrue();
    });
  });

  describe('colonnes', () => {
    it('affiche une colonne optionnelle, émet columnAdded / columnsChange, puis la retire', async () => {
      const t = setup();
      await t.settle();
      const added: string[] = [];
      t.table().columnAdded.subscribe(c => added.push(c.key));

      t.table().onColumnVisibilityChange(t.host.config.columns![3], true);
      await t.settle();
      expect(t.columnKeys()).toEqual(['name', 'team', 'status', 'score']);
      expect(added).toEqual(['score']);
      expect(t.host.columns.at(-1)).toEqual(['name', 'team', 'status', 'score']);
      expect(t.cells('score').length).toBe(5);

      t.table().onRemoveColumn('score');
      await t.settle();
      expect(t.columnKeys()).toEqual(['name', 'team', 'status']);
      expect(t.host.columns.at(-1)).toEqual(['name', 'team', 'status']);
    });

    it('affiche une colonne sans nom avec inFieldsMenu: false sans la proposer dans le menu Champs', async () => {
      const t = setup({
        columns: [
          { key: 'name', header: 'Nom' },
          { key: 'rank', value: row => `#${row.id}`, inFieldsMenu: false },
          { key: 'score', header: 'Score', optional: true },
        ],
      });
      await t.settle();

      expect(t.columnKeys()).toEqual(['name', 'rank']);
      expect(t.cells('rank')[0]).toBe('#1');
      expect(t.table()._organizer.menuBaseFields.map(column => column.key)).toEqual(['name']);
      expect(t.table()._organizer.menuOptionalFields.map(column => column.key)).toEqual(['score']);
      expect(t.root().querySelector('.head-text:empty')?.hasAttribute('title')).toBe(false);
    });

    it('ne compte pas la colonne sans menu dans le numérateur du menu Champs', async () => {
      const t = setup({
        columns: [
          { key: 'name', header: 'Nom' },
          { key: 'rank', value: row => `#${row.id}`, inFieldsMenu: false },
          { key: 'score', header: 'Score', optional: true },
        ],
      });
      await t.settle();

      expect(t.table().organizerState.visibleFields).toEqual(['name']);
      expect(t.table().organizerConfig.fields!.map(f => f.id)).toEqual(['name', 'score']);
    });

    it('garde l\'ordre de configuration du menu Champs à la sélection d\'un champ', async () => {
      const t = setup({
        columns: [
          { key: 'a', header: 'A', optional: true },
          { key: 'b', header: 'B' },
          { key: 'c', header: 'C', optional: true },
        ],
      });
      await t.settle();
      expect(t.table().organizerConfig.fields!.map(f => f.id)).toEqual(['b', 'a', 'c']);

      t.table().onColumnVisibilityChange(t.host.config.columns![2], true);
      await t.settle();
      expect(t.table().organizerConfig.fields!.map(f => f.id)).toEqual(['b', 'a', 'c']);
    });

    it('transmet la police des icônes au menu Champs et au groupement', async () => {
      const t = setup({
        columns: [
          { key: 'name', header: 'Nom', icon: 'person' },
          { key: 'steps', header: 'Étapes', icon: 'steppers', iconFontSet: 'material-symbols-outlined' },
        ],
      });
      await t.settle();
      const fields = t.table().organizerConfig.fields!;
      expect(fields.find(f => f.id === 'name')!.iconFontSet).toBeUndefined();
      expect(fields.find(f => f.id === 'steps')!.iconFontSet).toBe('material-symbols-outlined');
      expect(t.table().organizerConfig.groups!.find(g => g.id === 'steps')!.iconFontSet).toBe('material-symbols-outlined');
    });

    it('transmet une icône SVG à l\'en-tête, au menu Champs, au groupement et au Slice by', async () => {
      const svg = '<svg viewBox="0 0 24 24"><path d="M12 2l10 20H2z"/></svg>';
      const t = setup({
        columns: [
          { key: 'name', header: 'Nom', icon: 'person', iconSvg: svg },
          { key: 'steps', header: 'Étapes', icon: 'steppers' },
        ],
      });
      await t.settle();
      const headCell = t.root().querySelector('th.mat-column-name .head-cell')!;
      expect(headCell.querySelector('.head-icon-svg svg')).not.toBeNull();
      expect(headCell.querySelector('mat-icon.head-icon')).toBeNull();
      expect(t.table().organizerConfig.fields!.find(f => f.id === 'name')!.iconSvg).toBe(svg);
      expect(t.table().organizerConfig.groups!.find(g => g.id === 'name')!.iconSvg).toBe(svg);
      expect(t.table().organizerConfig.slices!.find(s => s.id === 'name')!.iconSvg).toBe(svg);
      expect(t.table().organizerConfig.fields!.find(f => f.id === 'steps')!.iconSvg).toBeUndefined();
    });

    it('nettoie le SVG de l\'en-tête avant rendu (pas de script ni de handler)', async () => {
      const malicious = '<svg viewBox="0 0 24 24" onload="window.__pwned = 1"><script>window.__pwned = 1</script><path d="M1 1" onclick="window.__pwned = 1"/></svg>';
      const t = setup({
        columns: [{ key: 'name', header: 'Nom', icon: 'person', iconSvg: malicious }],
      });
      await t.settle();
      const icon = t.root().querySelector('th.mat-column-name .head-icon-svg')!;
      expect(icon.querySelector('svg path')).not.toBeNull();
      expect(icon.querySelector('script')).toBeNull();
      expect(icon.innerHTML).not.toContain('onclick');
      expect(icon.innerHTML).not.toContain('onload');
    });

    it('refuse une colonne sans nom optionnelle ou lazy', () => {
      const optional = [{ key: 'name', header: 'Nom' }, { key: 'rank', value: (row: Row) => row.id, optional: true }] as TableColumnProvider<Row>[];
      const lazy = [{ key: 'name', header: 'Nom' }, { key: 'rank', value: (row: Row) => row.id, lazy: true }] as TableColumnProvider<Row>[];

      expect(() => setup({ columns: optional })).toThrowError(/'rank' n'a pas de header/);
      expect(() => setup({ columns: lazy })).toThrowError(/'rank' n'a pas de header/);
    });

    it('refuse de retirer la dernière colonne', async () => {
      const t = setup({ columns: [{ key: 'name', header: 'Nom' }] });
      await t.settle();
      t.table().onRemoveColumn('name');
      await t.settle();
      expect(t.columnKeys()).toEqual(['name']);
    });

    it('réordonne les colonnes par glisser-déposer quand enableColumnDragDrop est activé', async () => {
      const t = setup();
      await t.settle();
      const dragEvent = () => ({ preventDefault: () => undefined, dataTransfer: null }) as unknown as DragEvent;

      t.table().onHeaderDragStart('name', dragEvent());
      t.table().onHeaderDragOver('status', dragEvent());
      expect(t.table().isHeaderDropTarget('status')).toBeTrue();
      t.table().onHeaderDrop('status', dragEvent());
      await t.settle();
      expect(t.columnKeys()).toEqual(['team', 'status', 'name']);
      expect(t.table().draggedColumnKey).toBeNull();
    });

    it('réordonne les colonnes au clavier quand enableColumnDragDrop est activé', async () => {
      const t = setup();
      await t.settle();
      const key = (k: string) => ({ key: k, preventDefault: () => undefined }) as unknown as KeyboardEvent;

      t.table().onHeaderKeyDown('team', key('ArrowLeft'));
      expect(t.columnKeys()).toEqual(['team', 'name', 'status']);
      t.table().onHeaderKeyDown('team', key('ArrowLeft'));
      expect(t.columnKeys()).toEqual(['team', 'name', 'status']);
      t.table().onHeaderKeyDown('status', key('ArrowRight'));
      expect(t.columnKeys()).toEqual(['team', 'name', 'status']);
    });

    it('affiche la valeur calculée par le provider value d\'une colonne', async () => {
      const t = setup({ columns: [{ key: 'name', header: 'Nom', value: row => row.name.toUpperCase() }] });
      await t.settle();
      expect(t.cells('name')[0]).toBe('ITEM-01');
    });

    it('affiche un libellé pour les cellules vides', async () => {
      const t = setup({ data: [{ ...makeRows(1)[0], team: '' }] });
      await t.settle();
      expect(t.root().querySelector('td.mat-column-team .cell-empty')).not.toBeNull();
    });
  });

  describe('dimensionnement et épinglage', () => {
    const pinButton = (t: ReturnType<typeof setup>, key: string) =>
      t.root().querySelector<HTMLButtonElement>(`th.mat-column-${key} .pin-btn`);
    const dragEvent = () => ({ preventDefault: () => undefined, dataTransfer: null }) as unknown as DragEvent;
    const keyEvent = (key: string) => ({ key, preventDefault: () => undefined }) as unknown as KeyboardEvent;
    const savedPrefs = (saved: object) => localStorage.setItem('jqt_prefs_spec-table', JSON.stringify(saved));
    const visibleOrder = { columnOrder: ['name', 'team', 'status'], visibleColumns: ['name', 'team', 'status'] };
    const wideColumns = (): TableColumnProvider<Row>[] => [
      { key: 'name', header: 'Nom', minWidth: 600 },
      { key: 'team', header: 'Équipe', minWidth: 600 },
      { key: 'status', header: 'Statut', minWidth: 600 },
    ];
    // Le débordement est mesuré par ResizeObserver (asynchrone) : on attend l'apparition des boutons
    const settleWide = async (t: ReturnType<typeof setup>) => {
      await t.settle();
      for (let i = 0; i < 25 && t.count('.pin-btn') === 0; i++) {
        await new Promise(resolve => setTimeout(resolve, 20));
        await t.settle();
      }
    };

    it('n\'affiche le bouton d\'épinglage que lorsque le tableau défile horizontalement', async () => {
      const vertical = setup({ config: { pinning: { enabled: true } } });
      (vertical.fixture.debugElement.query(By.directive(TableComponent)).nativeElement as HTMLElement).style.height = '400px';
      await vertical.settle();
      await new Promise(resolve => setTimeout(resolve, 50));
      await vertical.settle();
      const scroller = vertical.root().querySelector<HTMLElement>('.table-body-scroll')!;
      expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
      expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
      expect(vertical.count('.pin-btn')).toBe(0);

      const wide = setup({ config: { pinning: { enabled: true } }, columns: wideColumns() });
      await settleWide(wide);
      expect(wide.count('.pin-btn')).toBe(3);
    });

    it('propose le bouton d\'épinglage d\'une colonne sans header comme les autres colonnes, au survol', async () => {
      const t = setup({
        config: { pinning: { enabled: true } },
        columns: [
          { key: 'name', minWidth: 600 },
          { key: 'team', header: 'Équipe', minWidth: 600 },
          { key: 'status', header: 'Statut', minWidth: 600 },
        ],
      });
      await settleWide(t);
      expect(pinButton(t, 'name')).not.toBeNull();
      expect(t.root().querySelector('th.mat-column-name .head-cell')!.classList.contains('has-pin')).toBeTrue();
      expect(pinButton(t, 'team')).not.toBeNull();
    });

    it('place le bouton d\'épinglage à gauche du titre, dans le conteneur head-lead', async () => {
      const t = setup({
        config: { pinning: { enabled: true } },
        columns: [
          { key: 'name', header: 'Nom', icon: 'person', minWidth: 600 },
          { key: 'team', header: 'Équipe', minWidth: 600 },
          { key: 'status', header: 'Statut', minWidth: 600 },
        ],
      });
      await settleWide(t);
      const btn = pinButton(t, 'name')!;
      const headCell = btn.closest('.head-cell')!;
      expect(headCell.firstElementChild?.classList.contains('head-lead')).toBe(true);
      expect(btn.closest('.head-lead')).not.toBeNull();
      expect(headCell.classList.contains('has-icon')).toBe(true);
      expect(pinButton(t, 'team')!.closest('.head-cell')!.classList.contains('has-icon')).toBe(false);
    });

    it('épingle plusieurs colonnes dans l\'ordre d\'épinglage et désactive les autres boutons à la limite maxColumns', async () => {
      const t = setup({ config: { pinning: { enabled: true, maxColumns: 2 } }, columns: wideColumns() });
      await settleWide(t);

      pinButton(t, 'status')!.click();
      await t.settle();
      expect(pinButton(t, 'name')!.disabled).toBe(false);
      pinButton(t, 'name')!.click();
      await t.settle();
      expect(t.columnKeys()).toEqual(['status', 'name', 'team']);
      expect(t.count('th.col-pinned')).toBe(2);
      expect(pinButton(t, 'status')!.getAttribute('aria-pressed')).toBe('true');
      expect(pinButton(t, 'team')!.disabled).toBe(true);
      expect(pinButton(t, 'status')!.disabled).toBe(false);
      expect(pinButton(t, 'name')!.disabled).toBe(false);

      // Une tentative directe au-delà de la limite n'a aucun effet
      t.table().togglePinColumn('team');
      await t.settle();
      expect(t.table()._pinnedColumnKeys).toEqual(['status', 'name']);
      expect(t.columnKeys()).toEqual(['status', 'name', 'team']);
    });

    it('autorise 3 colonnes épinglées par défaut', async () => {
      const t = setup({ columns: [...wideColumns(), { key: 'score', header: 'Score', minWidth: 600 }] });
      await settleWide(t);
      ['score', 'status', 'name'].forEach(key => t.table().togglePinColumn(key));
      await t.settle();
      expect(t.table()._pinnedColumnKeys).toEqual(['score', 'status', 'name']);
      expect(pinButton(t, 'team')!.disabled).toBe(true);
      t.table().togglePinColumn('team');
      expect(t.table()._pinnedColumnKeys.length).toBe(3);
    });

    it('publie le décalage left de chaque colonne épinglée et leur largeur cumulée, appliqués aux cellules du body', async () => {
      const t = setup({ config: { pinning: { enabled: true } }, columns: wideColumns() });
      await settleWide(t);
      t.table().togglePinColumn('status');
      t.table().togglePinColumn('name');
      await t.settle();
      const frame = t.root().querySelector<HTMLElement>('.table-frame')!;
      expect(frame.style.getPropertyValue('--jqt-pin-0')).toBe('0px');
      expect(parseFloat(frame.style.getPropertyValue('--jqt-pin-1'))).toBeCloseTo(600, 0);
      expect(parseFloat(frame.style.getPropertyValue('--jqt-pin-total'))).toBeCloseTo(1200, 0);
      const tds = Array.from(t.root().querySelectorAll<HTMLElement>('tr.mat-mdc-row:first-child td'));
      expect(tds.map(td => getComputedStyle(td).left.replace(/\.\d+px/, 'px'))).toEqual(['0px', '600px', 'auto']);
      expect(getComputedStyle(t.root().querySelector<HTMLElement>('td.mat-column-name')!).left).toBe('600px');
    });

    it('remet chaque colonne à sa position d\'origine quand les épingles sont retirées en ordre inverse', async () => {
      const t = setup({ config: { pinning: { enabled: true } }, columns: wideColumns() });
      await settleWide(t);
      t.table().togglePinColumn('status');
      t.table().togglePinColumn('team');
      await t.settle();
      expect(t.columnKeys()).toEqual(['status', 'team', 'name']);
      t.table().togglePinColumn('team');
      await t.settle();
      expect(t.columnKeys()).toEqual(['status', 'name', 'team']);
      t.table().togglePinColumn('status');
      await t.settle();
      expect(t.table()._pinnedColumnKeys).toEqual([]);
      expect(t.columnKeys()).toEqual(['name', 'team', 'status']);
    });

    it('permet d\'épingler une autre colonne après avoir désépinglé la première', async () => {
      const t = setup({ config: { pinning: { enabled: true } }, columns: wideColumns() });
      await settleWide(t);

      pinButton(t, 'status')!.click();
      await t.settle();
      pinButton(t, 'status')!.click();
      await t.settle();
      expect(pinButton(t, 'team')!.disabled).toBe(false);

      pinButton(t, 'team')!.click();
      await t.settle();
      expect(t.columnKeys()).toEqual(['team', 'name', 'status']);
      expect(t.count('th.col-pinned')).toBe(1);
      expect(t.count('td.col-pinned')).toBe(5);
    });

    it('remet la colonne épinglée à sa position d\'origine au désépinglage', async () => {
      const t = setup({ config: { pinning: { enabled: true } }, columns: wideColumns() });
      await settleWide(t);
      pinButton(t, 'status')!.click();
      await t.settle();
      expect(t.columnKeys()).toEqual(['status', 'name', 'team']);
      pinButton(t, 'status')!.click();
      await t.settle();
      expect(t.table()._pinnedColumnKeys).toEqual([]);
      expect(t.count('th.col-pinned')).toBe(0);
      expect(t.columnKeys()).toEqual(['name', 'team', 'status']);
    });

    it('ne fixe aucune largeur minimale de tableau sans largeur explicite', async () => {
      const t = setup();
      await t.settle();
      expect(t.table().tableMinWidth).toBeNull();
      expect(t.table().getColumnWidth('name')).toBe('auto');
    });

    it('calcule la largeur minimale du tableau depuis minWidth et width en px', async () => {
      const t = setup({
        columns: [
          { key: 'name', header: 'Nom', minWidth: 200 },
          { key: 'team', header: 'Équipe', width: '150px', minWidth: 300 },
          { key: 'status', header: 'Statut' },
        ],
      });
      await t.settle();
      expect(t.table().getColumnWidth('name')).toBe('200px');
      expect(t.table().getColumnWidth('team')).toBe('150px');
      expect(t.table().getColumnWidth('status')).toBe('auto');
      expect(t.table().tableMinWidth).toBe('350px');
    });

    it('n\'affiche aucun bouton d\'épinglage quand pinning est désactivé', async () => {
      const t = setup({ config: { pinning: { enabled: false } }, columns: wideColumns() });
      await settleWide(t);
      expect(t.count('.pin-btn')).toBe(0);
      t.table().togglePinColumn('status');
      await t.settle();
      expect(t.columnKeys()).toEqual(['name', 'team', 'status']);
    });

    it('active l\'épinglage par défaut, sans configuration', async () => {
      const t = setup({ columns: wideColumns() });
      await settleWide(t);
      expect(t.table().isPinningEnabled).toBeTrue();
      expect(t.count('.pin-btn')).toBe(3);
    });

    it('applique columnMinWidth aux colonnes sans minWidth ni width, sans écraser minWidth', async () => {
      const t = setup({
        config: { columnMinWidth: 120 },
        columns: [
          { key: 'name', header: 'Nom' },
          { key: 'team', header: 'Équipe', minWidth: 200 },
          { key: 'status', header: 'Statut', width: '150px' },
        ],
      });
      await t.settle();
      expect(t.table().getColumnWidth('name')).toBe('120px');
      expect(t.table().getColumnWidth('team')).toBe('200px');
      expect(t.table().getColumnWidth('status')).toBe('150px');
      expect(t.table().tableMinWidth).toBe('470px');
    });

    it('sans columnMinWidth, une colonne sans largeur reste auto', async () => {
      const t = setup({ columns: [{ key: 'name', header: 'Nom' }] });
      await t.settle();
      expect(t.table().getColumnWidth('name')).toBe('auto');
      expect(t.table().tableMinWidth).toBeNull();
    });

    it('convertit une largeur en % en px bornée par minWidth une fois le conteneur mesuré', async () => {
      const t = setup({
        columns: [
          { key: 'name', header: 'Nom', width: '30%', minWidth: 100000 },
          { key: 'team', header: 'Équipe', width: '70%' },
        ],
      });
      await t.settleMeasured();
      const viewport = (t.root().querySelector('.table-body-scroll') as HTMLElement).clientWidth;
      expect(t.table().getColumnWidth('name')).toBe('100000px');
      expect(t.table().getColumnWidth('team')).toBe(`${Math.max(0, viewport - 100000)}px`);
    });

    it('garde les % tels quels tant qu\'aucun minWidth n\'est atteint', async () => {
      const t = setup({
        columns: [
          { key: 'name', header: 'Nom', width: '30%', minWidth: 1 },
          { key: 'team', header: 'Équipe', width: '70%' },
        ],
      });
      await t.settle();
      expect(t.table().getColumnWidth('name')).toBe('30%');
      expect(t.table().getColumnWidth('team')).toBe('70%');
    });

    it('retire les colonnes en px fixe de la largeur répartie entre les colonnes en %', async () => {
      const t = setup({
        columns: [
          { key: 'name', header: 'Nom', width: '50%', minWidth: 900 },
          { key: 'team', header: 'Équipe', width: '50%' },
          { key: 'status', header: 'Statut', width: '100px' },
        ],
      });
      await t.settleMeasured();
      const viewport = (t.root().querySelector('.table-body-scroll') as HTMLElement).clientWidth;
      expect(t.table().getColumnWidth('name')).toBe('900px');
      expect(t.table().getColumnWidth('team')).toBe(`${Math.max(0, viewport - 100 - 900)}px`);
      expect(t.table().getColumnWidth('status')).toBe('100px');
    });

    it('fige les largeurs rendues des colonnes existantes à l\'ajout d\'une colonne', async () => {
      const t = setup({
        columns: [
          { key: 'name', header: 'Nom', width: '50%' },
          { key: 'team', header: 'Équipe', width: '50%' },
        ],
      });
      await t.settle();
      t.table().onAddColumn({ key: 'status', header: 'Statut' });
      await t.settle();
      expect(t.table().getColumnWidth('name')).toMatch(/^\d+px$/);
      expect(t.table().getColumnWidth('team')).toMatch(/^\d+px$/);
    });

    it('libère les colonnes épinglées à l\'entrée en mode édition, interdit l\'épinglage pendant l\'édition et les rétablit à l\'annulation', async () => {
      const t = setup({ columns: wideColumns() });
      await settleWide(t);
      t.table().togglePinColumn('status');
      t.table().togglePinColumn('team');
      await t.settle();
      expect(t.columnKeys()).toEqual(['status', 'team', 'name']);

      t.table().enterEditMode();
      await t.settle();
      expect(t.table()._pinnedColumnKeys).toEqual([]);
      expect(t.columnKeys()).toEqual(['name', 'team', 'status']);
      expect(t.count('.pin-btn')).toBe(0);
      expect(t.count('th.col-pinned')).toBe(0);

      t.table().togglePinColumn('team');
      await t.settle();
      expect(t.table()._pinnedColumnKeys).toEqual([]);
      expect(t.columnKeys()).toEqual(['name', 'team', 'status']);

      t.table().cancelEditMode();
      await t.settle();
      expect(t.table()._pinnedColumnKeys).toEqual(['status', 'team']);
      expect(t.columnKeys()).toEqual(['status', 'team', 'name']);
      expect(t.count('th.col-pinned')).toBe(2);
    });

    it('garde les colonnes épinglées en tête lors d\'un déplacement clavier ou glisser-déposer', async () => {
      const t = setup({ config: { pinning: { enabled: true } } });
      await t.settle();
      t.table().togglePinColumn('status');
      t.table().togglePinColumn('team');
      await t.settle();

      t.table().onHeaderKeyDown('status', keyEvent('ArrowRight'));
      expect(t.columnKeys().slice(0, 2)).toEqual(['status', 'team']);

      t.table().onHeaderDragStart('name', dragEvent());
      t.table().onHeaderDrop('status', dragEvent());
      await t.settle();
      expect(t.columnKeys().slice(0, 2)).toEqual(['status', 'team']);
      expect(t.columnKeys().length).toBe(3);
    });

    it('rend les colonnes épinglées fixes : sticky dans le body, compensées par transform dans l\'en-tête', async () => {
      const t = setup({ config: { pinning: { enabled: true } } });
      await t.settle();
      t.table().togglePinColumn('name');
      await t.settle();
      const th = t.root().querySelector<HTMLElement>('th.mat-column-name')!;
      const td = t.root().querySelector<HTMLElement>('td.mat-column-name')!;
      expect(getComputedStyle(td).position).toBe('sticky');
      expect(getComputedStyle(td).left).toBe('0px');
      expect(getComputedStyle(th).position).toBe('relative');
      expect(getComputedStyle(th).transform).not.toBe('none');
      expect(Number(getComputedStyle(th).zIndex)).toBeGreaterThan(Number(getComputedStyle(td).zIndex));
      expect(getComputedStyle(td).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
      expect(getComputedStyle(t.root().querySelector<HTMLElement>('td.mat-column-team')!).position).not.toBe('sticky');
    });

    it('sauvegarde et restaure les colonnes épinglées', async () => {
      const t = setup({ config: { pinning: { enabled: true } } });
      await t.settle();
      t.table().togglePinColumn('status');
      t.table().togglePinColumn('team');
      await t.settle();
      t.table().savePreferences();
      const saved = JSON.parse(localStorage.getItem('jqt_prefs_spec-table')!);
      expect(saved.pinnedColumns).toEqual(['status', 'team']);
      expect(saved.pinnedColumn).toBe('status');
      t.fixture.destroy();

      const restored = setup({ config: { pinning: { enabled: true } } });
      await restored.settle();
      expect(restored.columnKeys()).toEqual(['status', 'team', 'name']);
      expect(restored.count('th.col-pinned')).toBe(2);
    });

    it('désépingle après rechargement : chaque colonne retrouve sa place d\'origine', async () => {
      const t = setup({ config: { pinning: { enabled: true } } });
      await t.settle();
      t.table().togglePinColumn('status');
      t.table().togglePinColumn('team');
      await t.settle();
      t.table().savePreferences();
      expect(JSON.parse(localStorage.getItem('jqt_prefs_spec-table')!).pinnedOriginalIndexes).toEqual({ status: 2, team: 1 });
      t.fixture.destroy();

      const restored = setup({ config: { pinning: { enabled: true } } });
      await restored.settle();
      expect(restored.columnKeys()).toEqual(['status', 'team', 'name']);
      restored.table().togglePinColumn('team');
      await restored.settle();
      expect(restored.columnKeys()).toEqual(['status', 'name', 'team']);
      restored.table().togglePinColumn('status');
      await restored.settle();
      expect(restored.table()._pinnedColumnKeys).toEqual([]);
      expect(restored.columnKeys()).toEqual(['name', 'team', 'status']);
    });

    it('désépingle une préférence enregistrée sans positions d\'origine selon l\'ordre de la config', async () => {
      savedPrefs({ columnOrder: ['status', 'name', 'team'], visibleColumns: ['status', 'name', 'team'], pinnedColumns: ['status'] });
      const t = setup({ config: { pinning: { enabled: true } } });
      await t.settle();
      expect(t.columnKeys()).toEqual(['status', 'name', 'team']);
      t.table().togglePinColumn('status');
      await t.settle();
      expect(t.columnKeys()).toEqual(['name', 'team', 'status']);
    });

    it('ignore les positions d\'origine sauvegardées invalides', async () => {
      savedPrefs({
        columnOrder: ['status', 'name', 'team'], visibleColumns: ['status', 'name', 'team'],
        pinnedColumns: ['status'], pinnedOriginalIndexes: { status: -3, name: 'x' },
      });
      const t = setup({ config: { pinning: { enabled: true } } });
      await t.settle();
      t.table().togglePinColumn('status');
      await t.settle();
      expect(t.columnKeys()).toEqual(['name', 'team', 'status']);
    });

    it('restaure une préférence enregistrée avec l\'ancien format (pinnedColumn seul)', async () => {
      savedPrefs({ ...visibleOrder, pinnedColumn: 'status' });
      const t = setup({ config: { pinning: { enabled: true } } });
      await t.settle();
      expect(t.table()._pinnedColumnKeys).toEqual(['status']);
      expect(t.columnKeys()).toEqual(['status', 'name', 'team']);
    });

    it('ignore les colonnes épinglées sauvegardées qui ne sont plus visibles', async () => {
      savedPrefs({ ...visibleOrder, pinnedColumns: ['score', 'status'] });
      const t = setup({ config: { pinning: { enabled: true } } });
      await t.settle();
      expect(t.table()._pinnedColumnKeys).toEqual(['status']);
      expect(t.columnKeys()).toEqual(['status', 'name', 'team']);
    });

    it('n\'applique pas l\'épingle sauvegardée quand pinning est désactivé', async () => {
      savedPrefs({ ...visibleOrder, pinnedColumns: ['status'] });
      const t = setup({ config: { pinning: { enabled: false } } });
      await t.settle();
      expect(t.table()._pinnedColumnKeys).toEqual([]);
      expect(t.columnKeys()).toEqual(['name', 'team', 'status']);
    });

    it('réinitialise les épingles avec les préférences', async () => {
      const t = setup({ config: { pinning: { enabled: true } } });
      await t.settle();
      t.table().togglePinColumn('status');
      await t.settle();
      t.table().clearPreferences();
      await t.settle();
      expect(t.table()._pinnedColumnKeys).toEqual([]);
    });
  });

  describe('en-tête hors du scroll', () => {
    const wideColumns = (): TableColumnProvider<Row>[] => [
      { key: 'name', header: 'Nom', minWidth: 600 },
      { key: 'team', header: 'Équipe', minWidth: 600 },
      { key: 'status', header: 'Statut', minWidth: 600 },
    ];
    const frame = (t: ReturnType<typeof setup>, height = '400px') => {
      (t.fixture.debugElement.query(By.directive(TableComponent)).nativeElement as HTMLElement).style.height = height;
    };
    const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => resolve(undefined)));

    it('rend l\'en-tête dans une table dédiée, en dehors du conteneur de scroll', async () => {
      const t = setup();
      await t.settle();
      expect(t.count('.table-body-scroll th')).toBe(0);
      expect(t.count('.table-body-scroll tr.mat-mdc-header-row')).toBe(0);
      expect(t.count('.table-head-viewport th.mat-mdc-header-cell')).toBe(3);
    });

    it('aligne les colonnes de l\'en-tête sur celles du body', async () => {
      const t = setup({ columns: wideColumns() });
      await t.settle();
      const ths = Array.from(t.root().querySelectorAll<HTMLElement>('.table-head-viewport th'));
      const tds = Array.from(t.root().querySelectorAll<HTMLElement>('.table-body-scroll tr.mat-mdc-row:first-child td'));
      expect(tds.length).toBe(3);
      ths.forEach((th, i) => {
        expect(th.getBoundingClientRect().left).toBeCloseTo(tds[i].getBoundingClientRect().left, 0);
        expect(th.getBoundingClientRect().width).toBeCloseTo(tds[i].getBoundingClientRect().width, 0);
      });
    });

    it('garde les mêmes largeurs de colonnes quand la première ligne du body est une ligne de groupe', async () => {
      const t = setup({ columns: wideColumns() });
      await t.settle();
      t.table().onGroupByChange('team');
      await t.settle();
      expect(t.count('.group-header-row')).toBeGreaterThan(0);
      const widths = (selector: string) => Array.from(t.root().querySelectorAll<HTMLElement>(selector)).map(c => c.style.width);
      expect(widths('.table-head-viewport col')).toEqual(widths('.table-body-scroll col'));
      const th = t.root().querySelector<HTMLElement>('.table-head-viewport th.mat-column-team')!;
      expect(th.getBoundingClientRect().width).toBeCloseTo(600, 0);
    });

    it('réserve à l\'en-tête la largeur de la scrollbar verticale du body', async () => {
      const t = setup();
      frame(t);
      await t.settle();
      await new Promise(resolve => setTimeout(resolve, 50));
      await t.settle();
      const scroller = t.root().querySelector<HTMLElement>('.table-body-scroll')!;
      const head = t.root().querySelector<HTMLElement>('.table-head-viewport')!;
      expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
      expect(head.clientWidth).toBe(scroller.clientWidth);
    });

    it('synchronise le défilement horizontal de l\'en-tête avec celui du body par transform, dans le même frame', async () => {
      const t = setup({ columns: wideColumns() });
      await t.settle();
      const scroller = t.root().querySelector<HTMLElement>('.table-body-scroll')!;
      const head = t.root().querySelector<HTMLElement>('.table-head-viewport')!;
      const headTable = head.querySelector<HTMLElement>('table')!;
      expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
      scroller.scrollLeft = 120;
      await nextFrame();
      await nextFrame();
      expect(scroller.scrollLeft).toBeGreaterThan(0);
      expect(head.style.getPropertyValue('--jqt-scroll-x')).toBe(`${scroller.scrollLeft}px`);
      expect(head.scrollLeft).toBe(0);
      expect(new DOMMatrix(getComputedStyle(headTable).transform).m41).toBeCloseTo(-scroller.scrollLeft, 0);
    });

    it('garde une colonne épinglée de l\'en-tête fixe à l\'écran pendant le défilement', async () => {
      const t = setup({ columns: wideColumns() });
      await t.settle();
      t.table().togglePinColumn('name');
      await t.settle();
      const scroller = t.root().querySelector<HTMLElement>('.table-body-scroll')!;
      const th = t.root().querySelector<HTMLElement>('.table-head-viewport th.mat-column-name')!;
      const td = t.root().querySelector<HTMLElement>('.table-body-scroll td.mat-column-name')!;
      const before = th.getBoundingClientRect().left;
      scroller.scrollLeft = 150;
      await nextFrame();
      await nextFrame();
      expect(th.getBoundingClientRect().left).toBeCloseTo(before, 0);
      expect(th.getBoundingClientRect().left).toBeCloseTo(td.getBoundingClientRect().left, 0);
      const other = t.root().querySelector<HTMLElement>('.table-head-viewport th.mat-column-team')!;
      const otherCell = t.root().querySelector<HTMLElement>('.table-body-scroll td.mat-column-team')!;
      expect(other.getBoundingClientRect().left).toBeCloseTo(otherCell.getBoundingClientRect().left, 0);
    });

    it('reporte sur le body un défilement de l\'en-tête provoqué par le focus clavier', async () => {
      const t = setup({ columns: wideColumns() });
      await t.settle();
      const scroller = t.root().querySelector<HTMLElement>('.table-body-scroll')!;
      const head = t.root().querySelector<HTMLElement>('.table-head-viewport')!;
      head.scrollLeft = 80;
      await nextFrame();
      await nextFrame();
      expect(head.scrollLeft).toBe(0);
      expect(scroller.scrollLeft).toBeGreaterThan(0);
    });

    it('affiche les ombres d\'indication de défilement selon les colonnes cachées de chaque côté', async () => {
      const t = setup({ columns: wideColumns() });
      await t.settle();
      const frameEl = t.root().querySelector<HTMLElement>('.table-frame')!;
      const scroller = t.root().querySelector<HTMLElement>('.table-body-scroll')!;
      const opacity = (side: 'left' | 'right') => getComputedStyle(frameEl.querySelector(`.scroll-shadow-${side}`)!).opacity;
      await new Promise(resolve => setTimeout(resolve, 250));
      expect(frameEl.classList.contains('has-scroll-right')).toBeTrue();
      expect(frameEl.classList.contains('has-scroll-left')).toBeFalse();
      expect(opacity('right')).toBe('1');
      expect(opacity('left')).toBe('0');

      scroller.scrollLeft = 100;
      await nextFrame();
      await nextFrame();
      expect(frameEl.classList.contains('has-scroll-left')).toBeTrue();
      expect(frameEl.classList.contains('has-scroll-right')).toBeTrue();

      scroller.scrollLeft = scroller.scrollWidth;
      await nextFrame();
      await nextFrame();
      expect(frameEl.classList.contains('has-scroll-left')).toBeTrue();
      expect(frameEl.classList.contains('has-scroll-right')).toBeFalse();
    });

    it('n\'affiche aucune ombre quand le tableau ne défile pas horizontalement', async () => {
      const t = setup();
      await t.settle();
      await new Promise(resolve => setTimeout(resolve, 50));
      const frameEl = t.root().querySelector<HTMLElement>('.table-frame')!;
      expect(frameEl.classList.contains('has-scroll-left')).toBeFalse();
      expect(frameEl.classList.contains('has-scroll-right')).toBeFalse();
    });

    it('place l\'ombre gauche à la limite des colonnes épinglées', async () => {
      const t = setup({ columns: wideColumns() });
      await t.settle();
      t.table().togglePinColumn('name');
      await t.settle();
      const frameEl = t.root().querySelector<HTMLElement>('.table-frame')!;
      const scroller = t.root().querySelector<HTMLElement>('.table-body-scroll')!;
      scroller.scrollLeft = 100;
      await nextFrame();
      await nextFrame();
      const shadow = frameEl.querySelector<HTMLElement>('.scroll-shadow-left')!;
      const td = t.root().querySelector<HTMLElement>('td.mat-column-name')!;
      expect(shadow.getBoundingClientRect().left).toBeCloseTo(td.getBoundingClientRect().right, 0);
    });

    it('trie au clic sur l\'en-tête', async () => {
      const t = setup();
      await t.settle();
      t.root().querySelector<HTMLElement>('.table-head-viewport th.mat-column-name')!.click();
      await t.settle();
      t.root().querySelector<HTMLElement>('.table-head-viewport th.mat-column-name')!.click();
      await t.settle();
      expect(t.host.sorts.length).toBe(2);
      expect(t.cells('name')[0]).toBe('item-12');
    });
  });

  describe('lignes', () => {
    it('émet la ligne brute au clic, appelle onRowSelected et applique rowClass', async () => {
      const onRowSelected = jasmine.createSpy('onRowSelected');
      const t = setup({ config: { onRowSelected, rowClass: row => ({ 'is-ko': row.status === 'KO' }) } });
      await t.settle();

      const rows = t.root().querySelectorAll('tr.mat-mdc-row');
      expect(rows[1].classList).toContain('is-ko');
      expect(rows[0].classList).not.toContain('is-ko');

      (rows[1] as HTMLElement).click();
      expect(t.host.selected.length).toBe(1);
      expect(t.host.selected[0].id).toBe(2);
      expect(onRowSelected).toHaveBeenCalledOnceWith(t.host.data[1], jasmine.any(MouseEvent));
    });

    it('un clic sur un en-tête de groupe n\'émet pas de sélection de ligne', async () => {
      const t = setup();
      await t.settle();
      t.table().onGroupByChange('team');
      await t.settle();
      (t.root().querySelector('tr.group-header-row') as HTMLElement).click();
      expect(t.host.selected.length).toBe(0);
    });
  });

  describe('préférences', () => {
    it('sauvegarde colonnes, groupe et recherche puis les restaure dans un nouveau tableau', async () => {
      const t = setup();
      await t.settle();
      t.table().onColumnVisibilityChange(t.host.config.columns![3], true);
      t.table().onGroupByChange('team');
      t.search('a');
      t.table().savePreferences();
      expect(JSON.parse(localStorage.getItem('jqt_prefs_spec-table')!)).toEqual(jasmine.objectContaining({
        groupBy: 'team', visibleColumns: ['name', 'team', 'status', 'score'], search: 'a',
      }));
      t.fixture.destroy();

      const restored = setup();
      await restored.settle();
      expect(restored.columnKeys()).toEqual(['name', 'team', 'status', 'score']);
      expect(restored.table().activeGroupByKey).toBe('team');
      expect(restored.table().hasSavedPreferences).toBeTrue();
    });

    it('sauvegarde et restaure le nombre de lignes par page', async () => {
      const t = setup();
      await t.settle();
      t.table().paginator!.pageSize = 10;
      t.table().paginator!.page.emit({ pageIndex: 0, pageSize: 10, length: 12 });
      await t.settle();
      expect(t.cells('name').length).toBe(10);
      t.table().savePreferences();
      expect(JSON.parse(localStorage.getItem('jqt_prefs_spec-table')!).pageSize).toBe(10);
      t.fixture.destroy();

      const restored = setup();
      await restored.settle();
      expect(restored.cells('name').length).toBe(10);
      expect(restored.table().paginator!.pageSize).toBe(10);
    });

    it('conserve le nombre de lignes restauré après un group by puis un retour au tableau normal', async () => {
      localStorage.setItem('jqt_prefs_spec-table', JSON.stringify({ pageSize: 10, groupBy: 'team' }));
      const t = setup();
      await t.settle();
      expect(t.groupLabels()).toEqual(['Alpha', 'Beta', 'Gamma']);

      t.table().onGroupByChange(null);
      await t.settle();
      expect(t.cells('name').length).toBe(10);

      t.host.data = makeRows(12);
      await t.settle();
      expect(t.cells('name').length).toBe(10);
    });

    it('sauvegarde et restaure le nombre de lignes par groupe, y compris « tout afficher »', async () => {
      const t = setup();
      await t.settle();
      t.table().onGroupByChange('team');
      t.table().onGroupPageSizeChange(2);
      t.table().savePreferences();
      expect(JSON.parse(localStorage.getItem('jqt_prefs_spec-table')!).groupPageSize).toBe(2);
      t.fixture.destroy();

      const restored = setup();
      await restored.settle();
      expect(restored.table().groupPageSize).toBe(2);
      (restored.root().querySelector('tr.group-header-row') as HTMLElement).click();
      await restored.settle();
      expect(restored.cells('name').length).toBe(2);
      restored.table().onGroupPageSizeChange(0);
      restored.table().savePreferences();
      restored.fixture.destroy();

      const all = setup();
      await all.settle();
      expect(all.table().groupPageSize).toBe(0);
      (all.root().querySelector('tr.group-header-row') as HTMLElement).click();
      await all.settle();
      expect(all.cells('name').length).toBe(4);
    });

    it('ignore un nombre de lignes absent des options de la config', async () => {
      localStorage.setItem('jqt_prefs_spec-table', JSON.stringify({ pageSize: 7, groupPageSize: 9, groupBy: 'team' }));
      const t = setup();
      await t.settle();
      expect(t.table().groupPageSize).not.toBe(9);
      t.table().onGroupByChange(null);
      await t.settle();
      expect(t.cells('name').length).toBe(5);
    });

    it('une ancienne sauvegarde sans nombre de lignes garde les valeurs de la config', async () => {
      localStorage.setItem('jqt_prefs_spec-table', JSON.stringify({ groupBy: null }));
      const t = setup();
      await t.settle();
      expect(t.cells('name').length).toBe(5);
    });

    it('clearPreferences remet le nombre de lignes de la config', async () => {
      const t = setup();
      await t.settle();
      t.table().paginator!.pageSize = 10;
      t.table().paginator!.page.emit({ pageIndex: 0, pageSize: 10, length: 12 });
      await t.settle();
      t.table().onGroupPageSizeChange(5);
      t.table().savePreferences();

      t.table().clearPreferences();
      await t.settle();
      expect(t.cells('name').length).toBe(5);
      expect(t.table().groupPageSize).toBe(2);
    });

    it('clearPreferences restaure l\'état par défaut et supprime la sauvegarde', async () => {
      const t = setup();
      await t.settle();
      t.table().onColumnVisibilityChange(t.host.config.columns![3], true);
      t.table().onGroupByChange('team');
      t.table().savePreferences();

      t.table().clearPreferences();
      await t.settle();
      expect(t.columnKeys()).toEqual(['name', 'team', 'status']);
      expect(t.table().activeGroupByKey).toBeNull();
      expect(localStorage.getItem('jqt_prefs_spec-table')).toBeNull();
    });

    it('ignore une préférence qui référence des colonnes disparues', async () => {
      localStorage.setItem('jqt_prefs_spec-table', JSON.stringify({ columnOrder: ['ghost', 'team'], visibleColumns: ['ghost', 'team'] }));
      const t = setup();
      await t.settle();
      expect(t.columnKeys()).toEqual(['team']);
    });

    it('une préférence illisible est ignorée', async () => {
      localStorage.setItem('jqt_prefs_spec-table', '{broken');
      const t = setup();
      await t.settle();
      expect(t.columnKeys()).toEqual(['name', 'team', 'status']);
    });

    it('sauvegarde le tri de colonne et le restaure sans émettre sortChange', async () => {
      const t = setup();
      await t.settle();
      t.sortBy('name', 2);
      await t.settle();
      expect(t.cells('name')[0]).toBe('item-12');
      t.table().savePreferences();
      expect(JSON.parse(localStorage.getItem('jqt_prefs_spec-table')!).sort).toEqual({ active: 'name', direction: 'desc' });
      t.fixture.destroy();

      const restored = setup();
      await restored.settle();
      expect(restored.cells('name')).toEqual(['item-12', 'item-11', 'item-10', 'item-09', 'item-08']);
      expect(restored.table().sort!.active).toBe('name');
      expect(restored.table().sort!.direction).toBe('desc');
      expect(restored.host.sorts).toEqual([]);
    });

    it('un tri sauvegardé prime sur defaultSort', async () => {
      localStorage.setItem('jqt_prefs_spec-table', JSON.stringify({ sort: { active: 'name', direction: 'asc' } }));
      const t = setup({ config: { defaultSort: { active: 'name', direction: 'desc' } } });
      await t.settle();
      expect(t.cells('name')[0]).toBe('item-01');
      expect(t.table().sort!.direction).toBe('asc');
    });

    it('ignore un tri sur une colonne absente de la vue', async () => {
      localStorage.setItem('jqt_prefs_spec-table', JSON.stringify({ sort: { active: 'ghost', direction: 'desc' } }));
      const t = setup();
      await t.settle();
      expect(t.table().sort!.active).toBe('');
      expect(t.cells('name')[0]).toBe('item-01');
    });

    it('ignore un tri sur une colonne non triable', async () => {
      const columns = baseColumns().map(c => c.key === 'status' ? { ...c, sortable: false } : c);
      localStorage.setItem('jqt_prefs_spec-table', JSON.stringify({ sort: { active: 'status', direction: 'asc' } }));
      const t = setup({ columns });
      await t.settle();
      expect(t.table().sort!.active).toBe('');
    });

    it('sauvegarde et restaure l\'ordre des groupes', async () => {
      const t = setup();
      await t.settle();
      t.table().onGroupByChange('team');
      t.table().onGroupSortToggle('desc');
      await t.settle();
      t.table().savePreferences();
      expect(JSON.parse(localStorage.getItem('jqt_prefs_spec-table')!).groupSortOrder).toBe('desc');
      t.fixture.destroy();

      const restored = setup();
      await restored.settle();
      expect(restored.table().groupSortOrder).toBe('desc');
      expect(restored.groupLabels()).toEqual(['Gamma', 'Beta', 'Alpha']);
    });

    it('sauvegarde et restaure le critère de tri des groupes par volume', async () => {
      const data = rowsByTeam({ Alpha: 1, Beta: 3, Gamma: 2 });
      const t = setup({ data });
      await t.settle();
      t.table().onGroupByChange('team');
      t.table().onGroupSortByChange('count');
      await t.settle();
      t.table().savePreferences();
      expect(JSON.parse(localStorage.getItem('jqt_prefs_spec-table')!)).toEqual(jasmine.objectContaining({ groupSortBy: 'count', groupSortOrder: 'desc' }));
      t.fixture.destroy();

      const restored = setup({ data });
      await restored.settle();
      expect(restored.table().groupSortBy).toBe('count');
      expect(restored.groupLabels()).toEqual(['Beta', 'Gamma', 'Alpha']);
    });

    it('clearPreferences remet le critère de tri des groupes par nom', async () => {
      const t = setup({ data: rowsByTeam({ Alpha: 1, Beta: 3 }) });
      await t.settle();
      t.table().onGroupByChange('team');
      t.table().onGroupSortByChange('count');
      await t.settle();
      t.table().savePreferences();
      t.table().clearPreferences();
      await t.settle();
      expect(t.table().groupSortBy).toBe('key');
      expect(t.table().groupSortOrder).toBe('asc');
    });

    it('ignore un critère de tri de groupe invalide', async () => {
      localStorage.setItem('jqt_prefs_spec-table', JSON.stringify({ groupSortBy: 'foo' }));
      const t = setup();
      await t.settle();
      expect(t.table().groupSortBy).toBe('key');
    });

    it('clearPreferences remet le tri de colonne et l\'ordre des groupes par défaut', async () => {
      const t = setup();
      await t.settle();
      t.sortBy('name', 2);
      await t.settle();
      t.table().onGroupByChange('team');
      t.table().onGroupSortToggle('desc');
      await t.settle();
      t.table().savePreferences();
      expect(JSON.parse(localStorage.getItem('jqt_prefs_spec-table')!)).toEqual(jasmine.objectContaining({ sort: { active: 'name', direction: 'desc' }, groupSortOrder: 'desc' }));

      t.table().clearPreferences();
      await t.settle();
      expect(t.table().sort!.active).toBe('');
      expect(t.table().sort!.direction).toBe('');
      expect(t.table().groupSortOrder).toBe('asc');
      expect(localStorage.getItem('jqt_prefs_spec-table')).toBeNull();
    });

    it('clearPreferences réapplique defaultSort au lieu du tri utilisateur', async () => {
      const t = setup({ config: { defaultSort: { active: 'name', direction: 'desc' } } });
      await t.settle();
      t.sortBy('score', 1);
      await t.settle();
      expect(t.table().sort!.active).toBe('score');

      t.table().clearPreferences();
      await t.settle();
      expect(t.table().sort!.active).toBe('name');
      expect(t.cells('name')[0]).toBe('item-12');
    });
  });

  describe('snapshot visuel', () => {
    it('capture données filtrées, état et avertissement sur les fonctions non transportables', async () => {
      const t = setup({ config: { onRowSelected: () => undefined } });
      await t.settle();
      t.search('alpha');
      await t.settle();

      const draft = t.table().createVisualSnapshot('copie');
      expect(draft.type).toBe('table');
      expect((draft.data as Row[]).length).toBe(4);
      expect(draft.warnings?.length).toBeGreaterThan(0);
      expect((draft.state as { search: string }).search).toBe('alpha');
    });

    it('applyVisualSnapshot restaure colonnes, recherche et Group by, et signale les colonnes inconnues', async () => {
      const t = setup();
      await t.settle();

      const result = t.table().applyVisualSnapshot({
        type: 'table', label: 'c', config: {}, data: [], warnings: [],
        state: { columnOrder: ['team', 'ghost', 'name'], search: 'beta', groupBy: 'team' },
      } as any);
      await t.settle();

      expect(result.applied).toBeTrue();
      expect(result.skipped).toEqual(['ghost']);
      expect(t.columnKeys()).toEqual(['team', 'name']);
      expect(t.table().searchQuery).toBe('beta');
      expect(t.table().activeGroupByKey).toBe('team');
    });

    it('refuse un snapshot qui n\'est pas un tableau', async () => {
      const t = setup();
      expect(t.table().applyVisualSnapshot({ type: 'chart', state: {} } as any).applied).toBeFalse();
    });
  });

  describe('performance de la recherche', () => {
    it('ne reconstruit pas le panneau de slices à chaque frappe', async () => {
      const t = setup({ config: { slices: [{ title: 'Statut', columnKey: 'status' }] } });
      await t.settle();
      const rebuild = spyOn<any>(SlicePanelComponent.prototype, '_rebuildCache').and.callThrough();

      t.search('a');
      await t.settle();
      t.search('al');
      await t.settle();
      expect(rebuild).not.toHaveBeenCalled();
    });
  });

  describe('mode édition', () => {
    @Component({
      standalone: true,
      imports: [TableComponent, JqtCellDefDirective],
      template: `<jquery-table [config]="config" [data]="data">
        <ng-template jqtCellDef="score" let-row let-value="value"><b class="custom-score">{{ row.score }} pts</b></ng-template>
      </jquery-table>`,
    })
    class CustomCellHost {
      config: TableProvider<Row> = { columns: baseColumns().map(c => ({ ...c, optional: false }) as TableColumnProvider<Row>), pagination: { enabled: false }, search: { enabled: true } };
      data: Row[] = makeRows(3).map((r, i) => ({ ...r, team: i === 0 ? '' : r.team }));
    }

    const settle = async (fixture: ComponentFixture<CustomCellHost>) => {
      for (let round = 0; round < 6; round++) {
        fixture.detectChanges();
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      await fixture.whenStable();
      fixture.detectChanges();
    };

    it('conserve le rendu réel des cellules (template custom, valeur vide) et rend les lignes inertes', async () => {
      const fixture = TestBed.createComponent(CustomCellHost);
      await settle(fixture);
      const el = fixture.nativeElement as HTMLElement;
      const table = fixture.debugElement.query(By.directive(TableComponent)).componentInstance as TableComponent<Row>;
      const snapshot = () => Array.from(el.querySelectorAll('tr.mat-mdc-row td')).map(td => (td.textContent ?? '').trim());
      const before = snapshot();
      expect(el.querySelectorAll('tr.mat-mdc-row').length).toBe(3);
      expect(el.querySelectorAll('.custom-score').length).toBe(3);

      table.enterEditMode();
      await settle(fixture);

      expect(snapshot()).toEqual(before);
      expect(el.querySelectorAll('.custom-score').length).toBe(3);
      el.querySelectorAll('tr.mat-mdc-row').forEach(row => expect(row.hasAttribute('inert')).toBeTrue());
    });

    it('affiche une barre d\'édition avec un bouton Terminer à la place de la barre d\'outils ; Échap la ferme aussi', async () => {
      const fixture = TestBed.createComponent(CustomCellHost);
      await settle(fixture);
      const el = fixture.nativeElement as HTMLElement;
      const table = fixture.debugElement.query(By.directive(TableComponent)).componentInstance as TableComponent<Row>;
      expect(el.querySelector('.edit-bar')).toBeNull();

      table.enterEditMode();
      await settle(fixture);
      const done = el.querySelector<HTMLButtonElement>('.edit-bar .edit-bar-done');
      expect(done).not.toBeNull();
      expect(el.querySelector('.edit-confirm-btn')).toBeNull();

      done!.click();
      await settle(fixture);
      expect(el.querySelector('.edit-bar')).toBeNull();
      el.querySelectorAll('tr.mat-mdc-row').forEach(row => expect(row.hasAttribute('inert')).toBeFalse());

      table.enterEditMode();
      await settle(fixture);
      el.querySelector('jquery-table')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle(fixture);
      expect(el.querySelector('.edit-bar')).toBeNull();
    });

    it('indique le côté d\'insertion pendant un glisser-déposer et réinitialise une largeur au double-clic', async () => {
      const fixture = TestBed.createComponent(CustomCellHost);
      await settle(fixture);
      const el = fixture.nativeElement as HTMLElement;
      const table = fixture.debugElement.query(By.directive(TableComponent)).componentInstance as TableComponent<Row>;
      table.enterEditMode();
      await settle(fixture);

      const keys = el.querySelectorAll<HTMLElement>('.table-head-viewport th.mat-mdc-header-cell');
      expect(keys.length).toBeGreaterThan(2);
      keys.forEach(th => expect(th.getAttribute('draggable')).toBe('true'));

      const [first, second] = table.visibleColumns.map(c => c.key);
      table.onHeaderDragStart(first, { dataTransfer: null } as unknown as DragEvent);
      table.onHeaderDragOver(second, { preventDefault: () => undefined } as unknown as DragEvent);
      expect(table.headerDropSide(second)).toBe('after');
      table.onHeaderDragOver(first, { preventDefault: () => undefined } as unknown as DragEvent);
      expect(table.headerDropSide(first)).toBeNull();
      table.onHeaderDragEnd();
      table.onHeaderDragStart(second, { dataTransfer: null } as unknown as DragEvent);
      table.onHeaderDragOver(first, { preventDefault: () => undefined } as unknown as DragEvent);
      expect(table.headerDropSide(first)).toBe('before');
      table.onHeaderDragEnd();

      table._columnWidths = { [first]: 300 };
      table.onResizeDblClick(first, new MouseEvent('dblclick', { altKey: true }));
      expect(table._columnWidths[first]).toBeUndefined();
    });

    it('« Annuler » restaure l\'ordre et les largeurs d\'avant l\'édition, « Terminer » les conserve', async () => {
      const fixture = TestBed.createComponent(CustomCellHost);
      await settle(fixture);
      const el = fixture.nativeElement as HTMLElement;
      const table = fixture.debugElement.query(By.directive(TableComponent)).componentInstance as TableComponent<Row>;
      const order = () => table.visibleColumns.map(c => c.key);
      const initial = order();

      table.enterEditMode();
      await settle(fixture);
      table.onHeaderKeyDown(initial[0], new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      table._columnWidths = { ...table._columnWidths, [initial[0]]: 333 };
      await settle(fixture);
      expect(order()).not.toEqual(initial);

      el.querySelector<HTMLButtonElement>('.edit-bar .edit-bar-cancel')!.click();
      await settle(fixture);
      expect(order()).toEqual(initial);
      expect(table._columnWidths[initial[0]]).toBeUndefined();
      expect(el.querySelector('.edit-bar')).toBeNull();

      table.enterEditMode();
      await settle(fixture);
      table.onHeaderKeyDown(initial[0], new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      await settle(fixture);
      const moved = order();
      el.querySelector<HTMLButtonElement>('.edit-bar .edit-bar-done')!.click();
      await settle(fixture);
      expect(order()).toEqual(moved);
    });

    it('redimensionne au clavier (±10 / ±40 px), ajuste au contenu (Entrée) et réinitialise (Début)', async () => {
      const fixture = TestBed.createComponent(CustomCellHost);
      await settle(fixture);
      const el = fixture.nativeElement as HTMLElement;
      const table = fixture.debugElement.query(By.directive(TableComponent)).componentInstance as TableComponent<Row>;
      table.enterEditMode();
      await settle(fixture);
      const key = table.visibleColumns[0].key;
      const press = (k: string, shiftKey = false) => {
        const handle = el.querySelector<HTMLElement>('.table-head-viewport th .col-resize-handle')!;
        handle.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true, cancelable: true }));
      };

      table._columnWidths = { [key]: 400 };
      await settle(fixture);
      press('ArrowRight');
      expect(table._columnWidths[key]).toBe(410);
      press('ArrowLeft', true);
      expect(table._columnWidths[key]).toBe(370);

      press('Enter');
      const fitted = table._columnWidths[key];
      expect(fitted).toBeGreaterThanOrEqual(60);
      expect(fitted).toBeLessThan(370);

      press('Home');
      expect(table._columnWidths[key]).toBeUndefined();
    });

    it('un resize au pointeur suit le curseur, et Échap annule le geste sans quitter le mode édition', async () => {
      const fixture = TestBed.createComponent(CustomCellHost);
      await settle(fixture);
      const el = fixture.nativeElement as HTMLElement;
      const table = fixture.debugElement.query(By.directive(TableComponent)).componentInstance as TableComponent<Row>;
      table.enterEditMode();
      await settle(fixture);
      const key = table.visibleColumns[0].key;
      const handle = el.querySelector<HTMLElement>('.table-head-viewport th .col-resize-handle')!;
      const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const pointer = (type: string, clientX: number, target: EventTarget = window) =>
        target.dispatchEvent(new PointerEvent(type, { clientX, pointerId: 1, pointerType: 'mouse', button: 0, bubbles: true, cancelable: true }));

      pointer('pointerdown', 100, handle);
      const start = table._columnWidths[key];
      expect(table.resizingKey).toBe(key);
      pointer('pointermove', 160);
      await frame();
      expect(table._columnWidths[key]).toBe(start + 60);
      pointer('pointerup', 160);
      expect(table.resizingKey).toBeNull();
      expect(table._columnWidths[key]).toBe(start + 60);

      pointer('pointerdown', 100, handle);
      pointer('pointermove', 220);
      await frame();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(table.resizingKey).toBeNull();
      expect(table._columnWidths[key]).toBe(start + 60);
      await settle(fixture);
      expect(el.querySelector('.edit-bar')).not.toBeNull();
    });
  });
});
