import { ComponentFixture, TestBed } from '@angular/core/testing';
import { field } from '@oneteme/jquery-core';
import { JQTL_I18N } from '../../jqtl-i18n.token';
import { TimelineProvider } from '../../model/jquery-timeline.model';
import { TimelineComponent } from './timeline.component';

interface Task {
  id: number;
  label: string;
  start: Date;
  end: Date | null;
  lane: string;
  kind: string;
}

const T0 = Date.UTC(2026, 0, 1);
const HOUR = 3_600_000;
const task = (id: number, kind = 'build', lane = 'ci', end: Date | null | 'auto' = 'auto'): Task => ({
  id,
  label: `Task ${id}`,
  start: new Date(T0 + id * HOUR),
  end: end === 'auto' ? new Date(T0 + id * HOUR + HOUR / 2) : end,
  lane,
  kind,
});

const baseConfig = (): TimelineProvider<Task> => ({
  height: '300px',
  item: { id: field('id'), start: field('start'), end: field('end'), content: field('label'), group: field('lane') },
});

describe('TimelineComponent', () => {
  let fixture: ComponentFixture<TimelineComponent<Task>>;
  let component: TimelineComponent<Task>;

  const internals = () => component as any;
  const itemIds = (): (string | number)[] => internals().items.getIds();
  const groupIds = (): (string | number)[] => internals().groups.getIds();
  const root = (): HTMLElement => fixture.nativeElement;

  function create(config: TimelineProvider<Task>, data: Task[] | null | undefined, providers: any[] = []): void {
    TestBed.configureTestingModule({ imports: [TimelineComponent], providers });
    fixture = TestBed.createComponent(TimelineComponent<Task>);
    component = fixture.componentInstance;
    component.config = config;
    component.data = data;
    fixture.detectChanges();
  }

  function update(config: TimelineProvider<Task>, data: Task[] | null | undefined): void {
    fixture.componentRef.setInput('config', config);
    fixture.componentRef.setInput('data', data);
    fixture.detectChanges();
  }

  afterEach(() => {
    fixture?.destroy();
    localStorage.clear();
  });

  it('crée l\'instance vis-timeline, charge les items et émet timelineReady', () => {
    TestBed.configureTestingModule({ imports: [TimelineComponent] });
    fixture = TestBed.createComponent(TimelineComponent<Task>);
    component = fixture.componentInstance;
    component.config = baseConfig();
    component.data = [task(1), task(2), task(3)];
    let ready: unknown;
    component.timelineReady.subscribe(t => (ready = t));
    fixture.detectChanges();

    expect(ready).toBeDefined();
    expect(itemIds().length).toBe(3);
    expect(root().querySelector('.vis-timeline')).not.toBeNull();
  });

  it('marque les items sans fin comme « en cours » quand inProgress est activé', () => {
    create({ ...baseConfig(), inProgress: { enabled: true, end: new Date(T0 + 10 * HOUR) } }, [task(1), task(2, 'build', 'ci', null)]);
    const open = internals().items.get(2);
    expect(open.className).toContain('in-progress');
    expect(new Date(open.end).getTime()).toBe(T0 + 10 * HOUR);
    expect(internals().items.get(1).className).toBeUndefined();
  });

  it('applique le windowing au-delà du seuil et le suit lors d\'un changement de plage', () => {
    const data = Array.from({ length: 300 }, (_, i) => task(i + 1));
    create({ ...baseConfig(), windowing: { enabled: true, threshold: 50 } }, data);
    const timeline = internals().timeline;

    timeline.setWindow(new Date(T0), new Date(T0 + 20 * HOUR), { animation: false });
    timeline.emit('rangechanged', { start: new Date(T0), end: new Date(T0 + 20 * HOUR), byUser: false });

    expect(itemIds().length).toBeGreaterThan(0);
    expect(itemIds().length).toBeLessThan(data.length);
    expect(itemIds().every(id => (id as number) <= 22)).toBeTrue();
  });

  it('désactive le windowing sous le seuil', () => {
    create({ ...baseConfig(), windowing: { threshold: 50 } }, Array.from({ length: 10 }, (_, i) => task(i + 1)));
    const timeline = internals().timeline;
    timeline.setWindow(new Date(T0), new Date(T0 + 2 * HOUR), { animation: false });
    timeline.emit('rangechanged', { start: new Date(T0), end: new Date(T0 + 2 * HOUR), byUser: false });
    expect(itemIds().length).toBe(10);
  });

  it('conserve la plage visible quand les données sont remplacées', () => {
    const config = baseConfig();
    create(config, [task(1), task(2), task(3)]);
    const timeline = internals().timeline;
    const start = new Date(T0 - 5 * HOUR);
    const end = new Date(T0 + 30 * HOUR);
    timeline.setWindow(start, end, { animation: false });

    update(config, [task(1), task(2), task(3), task(4)]);

    const window = timeline.getWindow();
    expect(window.start.getTime()).toBe(start.getTime());
    expect(window.end.getTime()).toBe(end.getTime());
    expect(itemIds().length).toBe(4);
  });

  it('filtre les items et masque les groupes vides pendant une recherche', () => {
    const config: TimelineProvider<Task> = {
      ...baseConfig(),
      groups: [{ id: 'ci', content: 'CI' }, { id: 'ops', content: 'Ops' }],
      search: { enabled: true, debounceMs: 0 },
    };
    create(config, [task(1, 'build', 'ci'), task(2, 'build', 'ops')]);
    const emitted: string[] = [];
    component.searchChange.subscribe(q => emitted.push(q));

    component.onSearchInput('task 2');

    expect(itemIds()).toEqual([2]);
    expect(groupIds()).toEqual(['ops']);
    expect(component.matchedCount).toBe(1);
    expect(emitted).toEqual(['task 2']);

    component.clearSearch();
    expect(itemIds().length).toBe(2);
    expect(groupIds().length).toBe(2);
  });

  it('applique la requête initiale de la config', () => {
    create({ ...baseConfig(), search: { enabled: true, initialQuery: 'task 1', debounceMs: 0 } }, [task(1), task(2)]);
    expect(itemIds()).toEqual([1]);
  });

  it('masque les items d\'un type via la légende et émet legendChange', () => {
    const config: TimelineProvider<Task> = {
      ...baseConfig(),
      legend: { enabled: true, type: field('kind'), showCounts: true },
    };
    create(config, [task(1, 'build'), task(2, 'test'), task(3, 'test')]);
    expect(component.legendChips.map(c => c.key)).toEqual(['build', 'test']);
    const emitted: string[][] = [];
    component.legendChange.subscribe(h => emitted.push(h));

    component.toggleType('test');
    expect(itemIds()).toEqual([1]);
    expect(emitted).toEqual([['test']]);

    component.toggleType('test');
    expect(itemIds().length).toBe(3);
  });

  it('regroupe dynamiquement les items puis revient aux groupes de la config', () => {
    const config: TimelineProvider<Task> = {
      ...baseConfig(),
      groups: [{ id: 'ci', content: 'CI' }],
      organizer: { enabled: true, groupBy: [{ key: 'kind', label: 'Type', group: field('kind') }] },
    };
    create(config, [task(1, 'build'), task(2, 'test')]);
    const emitted: (string | null)[] = [];
    component.groupByChange.subscribe(k => emitted.push(k));

    component.setGroupBy('kind');
    expect(groupIds().sort()).toEqual(['build', 'test']);

    component.setGroupBy('unknown');
    expect(groupIds()).toEqual(['ci']);
    expect(emitted).toEqual(['kind', null]);
  });

  it('affiche les messages d\'état vide, surchargeables par JQTL_I18N et config.labels', () => {
    create(baseConfig(), [], [{ provide: JQTL_I18N, useValue: { emptyState: 'Nothing here' } }]);
    fixture.detectChanges();
    expect(root().querySelector('.jqt-timeline-empty')?.textContent?.trim()).toBe('Nothing here');

    update({ ...baseConfig(), labels: { empty: 'Vide' } }, []);
    expect(root().querySelector('.jqt-timeline-empty')?.textContent?.trim()).toBe('Vide');
  });

  it('n\'affiche pas de message tant que les données ne sont pas fournies', () => {
    create(baseConfig(), null);
    expect(root().querySelector('.jqt-timeline-empty')).toBeNull();
  });

  it('émet itemClick avec la ligne source', () => {
    create(baseConfig(), [task(1), task(2)]);
    const clicks: unknown[] = [];
    component.itemClick.subscribe(e => clicks.push(e.row));
    internals().timeline.emit('click', { item: 2, event: undefined });
    expect(clicks).toEqual([jasmine.objectContaining({ id: 2 })]);
  });

  it('mémorise et restaure la vue (types masqués, regroupement) via les préférences', () => {
    const config: TimelineProvider<Task> = {
      ...baseConfig(),
      legend: { enabled: true, type: field('kind') },
      organizer: { enabled: true, groupBy: [{ key: 'kind', label: 'Type', group: field('kind') }] },
      preferences: { enabled: true, id: 'spec' },
    };
    create(config, [task(1, 'build'), task(2, 'test')]);
    component.toggleType('test');
    component.setGroupBy('kind');
    component.savePreferences();
    expect(JSON.parse(localStorage.getItem('jqtl_prefs_spec')!)).toEqual({ hiddenTypes: ['test'], groupBy: 'kind' });
    fixture.destroy();

    TestBed.resetTestingModule();
    create(config, [task(1, 'build'), task(2, 'test')]);
    expect(itemIds()).toEqual([1]);
    expect(groupIds()).toEqual(['build', 'test']);

    component.clearPreferences();
    expect(localStorage.getItem('jqtl_prefs_spec')).toBeNull();
  });

  it('exporte en CSV les items filtrés avec le nom des lanes et un nom de fichier .csv', async () => {
    const created: Blob[] = [];
    spyOn(URL, 'createObjectURL').and.callFake((blob: Blob | MediaSource) => {
      created.push(blob as Blob);
      return 'blob:spec';
    });
    spyOn(URL, 'revokeObjectURL');
    spyOn(HTMLAnchorElement.prototype, 'click');
    create(
      {
        ...baseConfig(),
        groups: [{ id: 'ci', content: 'Intégration' }],
        export: { enabled: true, filename: 'rapport' },
        search: { enabled: true, initialQuery: '=formula' },
      },
      [{ ...task(1), label: '=formula' }, task(2)],
    );
    component.exportCsv();

    expect(created.length).toBe(1);
    const text = await created[0].text();
    const lines = text.replace('\uFEFF', '').split('\n');
    expect(lines.length).toBe(2);
    expect(lines[1]).toContain("'=formula");
    expect(lines[1]).toContain('Intégration');
  });

  it('n\'exporte rien quand l\'export n\'est pas activé', () => {
    const spy = spyOn(URL, 'createObjectURL');
    create(baseConfig(), [task(1)]);
    component.exportCsv();
    expect(spy).not.toHaveBeenCalled();
  });

  it('libère le timer d\'état à la destruction', () => {
    create({ ...baseConfig(), preferences: { enabled: true, id: 'spec' } }, [task(1)]);
    component.savePreferences();
    expect(component.statusMessage).not.toBeNull();
    expect(() => fixture.destroy()).not.toThrow();
  });
});
