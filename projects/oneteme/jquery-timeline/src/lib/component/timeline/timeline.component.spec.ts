import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OverlayContainer } from '@angular/cdk/overlay';
import { field, FullscreenManager } from '@oneteme/jquery-core';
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
    expect(itemIds().every(id => (id as number) <= 26)).toBeTrue();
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
    expect(internals().groups.get({ order: 'order' }).map((g: any) => g.id)).toEqual(['ci', 'ops']);
  });

  it('applique la requête initiale de la config', () => {
    create({ ...baseConfig(), search: { enabled: true, initialQuery: 'task 1', debounceMs: 0 } }, [task(1), task(2)]);
    expect(itemIds()).toEqual([1]);
  });

  it('filtre les items via « Filtrer par » (initialFilters, panneau) et émet filtersChange', () => {
    const config: TimelineProvider<Task> = {
      ...baseConfig(),
      legend: { type: field('kind') },
      organizer: { enabled: true, initialFilters: { type: ['test'] } },
    };
    create(config, [task(1, 'build'), task(2, 'test'), task(3, 'test')]);
    expect(itemIds()).toEqual([2, 3]);
    expect(component.filterSlices.keys).toEqual(['type']);
    const emitted: unknown[] = [];
    component.filtersChange.subscribe(s => emitted.push(s));

    component.onFilterSelectionChange([['build']]);
    expect(itemIds()).toEqual([1]);
    component.onFilterSelectionChange([[]]);
    expect(itemIds().length).toBe(3);
    expect(emitted).toEqual([{ type: ['build'] }, {}]);
  });

  it('garde les items sans type quand le filtre Type est actif', () => {
    const config: TimelineProvider<Task> = { ...baseConfig(), legend: { type: r => (r.kind === 'none' ? undefined : r.kind) } };
    create(config, [task(1, 'build'), task(2, 'none')]);
    component.onOrganizerViewChange({ type: 'sliceSelected', state: { selectedSlices: ['type'] } } as any);
    component.onFilterSelectionChange([['test']]);
    expect(itemIds()).toEqual([2]);
  });

  it('n\'affiche le panneau qu\'avec un filtre coché : sélection initiale ou choix dans l\'Organizer', () => {
    const legend = { type: (r: Task) => r.kind };
    create({ ...baseConfig(), legend }, [task(1, 'build'), task(2, 'test')]);
    expect(component.filtersOpen).toBeFalse();
    component.onOrganizerViewChange({ type: 'sliceSelected', state: { selectedSlices: ['type'] } } as any);
    expect(component.filtersOpen).toBeTrue();
    fixture.destroy();

    TestBed.resetTestingModule();
    create({ ...baseConfig(), legend, organizer: { enabled: true, initialFilters: { type: ['test'] } } }, [task(1, 'build'), task(2, 'test')]);
    expect(component.filtersOpen).toBeTrue();
    expect(itemIds()).toEqual([2]);
  });

  it('filtre sur un filtre personnalisé et masque un filtre depuis le menu Organizer', () => {
    const config: TimelineProvider<Task> = {
      ...baseConfig(),
      organizer: { enabled: true, filters: [{ key: 'lane', label: 'Lane', value: r => r.lane }], initialFilters: { lane: ['ops'] } },
    };
    create(config, [task(1, 'build', 'ci'), task(2, 'build', 'ops')]);
    expect(itemIds()).toEqual([2]);

    component.onOrganizerViewChange({ type: 'sliceSelected', state: { selectedSlices: [] } } as any);
    expect(component.filterSlices.keys).toEqual([]);
    expect(itemIds().length).toBe(2);
  });

  it('affiche un seul champ : il remplace le libellé de l\'item et s\'ajoute au tooltip', () => {
    const config: TimelineProvider<Task> = {
      ...baseConfig(),
      organizer: {
        enabled: true,
        fields: [
          { key: 'kind', label: 'Type', value: r => r.kind, target: 'label' },
          { key: 'lane', label: 'Lane', value: r => r.lane, target: 'tooltip' },
        ],
      },
    };
    create(config, [task(1, 'build', 'ci')]);
    expect(internals().items.get(1).content).toBe('build');
    expect(internals().items.get(1).title).toBeUndefined();

    component.onOrganizerViewChange({ type: 'fieldToggled', state: { visibleFields: ['kind', 'lane'] } } as any);
    expect(internals().items.get(1).content).toBe('Task 1');
    expect(internals().items.get(1).title).toContain('ci');
  });

  it('garde toujours un champ sélectionné : décocher le champ actif est sans effet', () => {
    const config: TimelineProvider<Task> = {
      ...baseConfig(),
      organizer: {
        enabled: true,
        fields: [
          { key: 'kind', label: 'Type', value: r => r.kind, target: 'label' },
          { key: 'lane', label: 'Lane', value: r => r.lane, target: 'label' },
        ],
      },
    };
    create(config, [task(1, 'build', 'ci')]);
    component.onOrganizerViewChange({ type: 'fieldToggled', state: { visibleFields: ['lane'] } } as any);
    expect(internals().items.get(1).content).toBe('ci');

    component.onOrganizerViewChange({ type: 'fieldToggled', state: { visibleFields: [] } } as any);
    expect(internals().items.get(1).content).toBe('ci');
  });

  it('garde la sélection initiale une fois le panneau rendu et réagit à un clic dans le panneau', async () => {
    const config: TimelineProvider<Task> = {
      ...baseConfig(),
      legend: { type: field('kind') },
      organizer: { enabled: true, initialFilters: { type: ['test'] } },
    };
    create(config, [task(1, 'build'), task(2, 'test'), task(3, 'test')]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root().querySelector('slice-panel')).not.toBeNull();
    expect(itemIds()).toEqual([2, 3]);

    const items = Array.from(root().querySelectorAll<HTMLElement>('slice-panel .slice-item'));
    const build = items.find(el => el.textContent?.trim().toLowerCase().startsWith('build'));
    expect(build).toBeDefined();
    build!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(itemIds().sort()).toEqual([1, 2, 3]);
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

  it('rattache les items à leurs nouveaux groupes lorsqu\'on change de regroupement', () => {
    const config: TimelineProvider<Task> = {
      ...baseConfig(),
      organizer: {
        enabled: true,
        groupBy: [
          { key: 'kind', label: 'Type', group: field('kind') },
          { key: 'upper', label: 'Majuscules', group: (r: Task) => r.kind.toUpperCase() },
        ],
      },
    };
    create(config, [task(1, 'build'), task(2, 'test')]);

    component.setGroupBy('kind');
    component.setGroupBy('upper');

    const vis = internals().timeline.itemSet;
    expect(groupIds().sort()).toEqual(['BUILD', 'TEST']);
    expect(vis.items[1].parent.groupId).toBe('BUILD');
    expect(vis.items[1].groupShowing).toBe(true);
  });

  it('« Empiler » décoché : une lane par item, chronologique, conservée après recherche et rafraîchissement', () => {
    const config: TimelineProvider<Task> = {
      ...baseConfig(),
      search: { enabled: true, debounceMs: 0 },
      organizer: { enabled: true, showStack: true, groupBy: [{ key: 'kind', label: 'Type', group: field('kind') }], defaultGroupBy: 'kind' },
    };
    create(config, [task(3, 'build'), task(1, 'build'), task(2, 'test')]);
    const lanes = (): string[] => internals().groups.get({ order: 'order' }).map((g: any) => g.content);
    const emitted: boolean[] = [];
    component.stackedChange.subscribe(s => emitted.push(s));
    expect(component.organizerConfig.showStack).toBeTrue();

    component.onOrganizerViewChange({ type: 'stackToggled', state: { stacked: false } } as any);
    expect(lanes()).toEqual(['build', 'test', 'build']);
    expect(component.organizerState.stacked).toBeFalse();
    const vis = internals().timeline.itemSet;
    expect(vis.items[1].parent.groupId).toBe(internals().items.get(1).group);

    component.onSearchInput('task 3');
    expect(lanes()).toEqual(['build']);
    component.clearSearch();
    component.refresh();
    expect(lanes()).toEqual(['build', 'test', 'build']);

    component.onOrganizerViewChange({ type: 'stackToggled', state: { stacked: true } } as any);
    expect(groupIds().sort()).toEqual(['build', 'test']);
    expect(emitted).toEqual([false, true]);
  });

  it('mémorise « Empiler » dans les préférences et revient à defaultStacked à leur effacement', () => {
    const config: TimelineProvider<Task> = {
      ...baseConfig(),
      organizer: { enabled: true, showStack: true, groupBy: [{ key: 'kind', label: 'Type', group: field('kind') }], defaultGroupBy: 'kind' },
      preferences: { enabled: true, id: 'spec' },
    };
    create(config, [task(1, 'build'), task(2, 'build')]);
    component.setStacked(false);
    component.savePreferences();
    fixture.destroy();

    TestBed.resetTestingModule();
    create(config, [task(1, 'build'), task(2, 'build')]);
    expect(groupIds().length).toBe(2);

    component.clearPreferences();
    expect(groupIds()).toEqual(['build']);
  });

  it('ignore le clic sur le regroupement actif quand allowUngroup est false', () => {
    const config: TimelineProvider<Task> = {
      ...baseConfig(),
      organizer: { enabled: true, allowUngroup: false, groupBy: [{ key: 'kind', label: 'Type', group: field('kind') }], defaultGroupBy: 'kind' },
    };
    create(config, [task(1, 'build'), task(2, 'test')]);
    const emitted: (string | null)[] = [];
    component.groupByChange.subscribe(k => emitted.push(k));

    // L'organizer émet une sélection vide lorsqu'on reclique sur le groupe actif.
    component.onOrganizerViewChange({ type: 'groupBySelected', state: { selectedGroupBy: undefined } } as any);
    expect(groupIds().sort()).toEqual(['build', 'test']);
    expect(emitted).toEqual([]);
  });

  it('retire le regroupement au clic sur le groupe actif par défaut', () => {
    const config: TimelineProvider<Task> = {
      ...baseConfig(),
      organizer: { enabled: true, groupBy: [{ key: 'kind', label: 'Type', group: field('kind') }], defaultGroupBy: 'kind' },
    };
    create(config, [task(1, 'build'), task(2, 'test')]);

    component.onOrganizerViewChange({ type: 'groupBySelected', state: { selectedGroupBy: undefined } } as any);
    expect(groupIds()).toEqual([]);
  });

  it('place les items sans valeur dans une lane « Non renseigné » en dernier', () => {
    const config: TimelineProvider<Task> = {
      ...baseConfig(),
      organizer: { enabled: true, groupBy: [{ key: 'kind', label: 'Type', group: r => (r.kind === 'none' ? undefined : r.kind) }] },
    };
    create(config, [task(1, 'build'), task(2, 'none')]);
    component.setGroupBy('kind');
    expect(internals().items.get(2).group).toBe('?');
    expect(internals().groups.get('?').content).toBe('Non renseigné');
    expect(groupIds()).toEqual(['build', '?']);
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

  it('mémorise et restaure la vue (filtres, champ sélectionné, regroupement) via les préférences', () => {
    const config: TimelineProvider<Task> = {
      ...baseConfig(),
      legend: { type: field('kind') },
      organizer: {
        enabled: true,
        groupBy: [{ key: 'kind', label: 'Type', group: field('kind') }],
        fields: [
          { key: 'lane', label: 'Lane', value: r => r.lane, target: 'label' },
          { key: 'kind', label: 'Type', value: r => r.kind, target: 'label' },
        ],
      },
      preferences: { enabled: true, id: 'spec' },
    };
    create(config, [task(1, 'build'), task(2, 'test')]);
    component.onOrganizerViewChange({ type: 'sliceSelected', state: { selectedSlices: ['type'] } } as any);
    component.onFilterSelectionChange([['build']]);
    component.onOrganizerViewChange({ type: 'fieldToggled', state: { visibleFields: ['kind'] } } as any);
    component.setGroupBy('kind');
    component.savePreferences();
    expect(JSON.parse(localStorage.getItem('jqtl_prefs_spec')!)).toEqual({
      filters: { type: ['build'] }, hiddenFilters: [], fields: ['kind'], groupBy: 'kind',
    });
    fixture.destroy();

    TestBed.resetTestingModule();
    create(config, [task(1, 'build'), task(2, 'test')]);
    expect(itemIds()).toEqual([1]);
    expect(groupIds()).toEqual(['build']);
    expect(internals().items.get(1).content).toBe('build');

    component.clearPreferences();
    expect(localStorage.getItem('jqtl_prefs_spec')).toBeNull();
    expect(itemIds().length).toBe(2);
    expect(internals().items.get(1).content).toBe('ci');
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

  it('exporte le texte d\'un libellé de lane fourni en élément HTML', async () => {
    const created: Blob[] = [];
    spyOn(URL, 'createObjectURL').and.callFake((blob: Blob | MediaSource) => {
      created.push(blob as Blob);
      return 'blob:spec';
    });
    spyOn(URL, 'revokeObjectURL');
    spyOn(HTMLAnchorElement.prototype, 'click');
    const content = document.createElement('div');
    content.innerHTML = '<b>Intégration</b>\n  <span>continue</span>';
    create({ ...baseConfig(), groups: [{ id: 'ci', content }], export: { enabled: true } }, [task(1)]);

    component.exportCsv();

    const line = (await created[0].text()).split('\n')[1];
    expect(line).toContain('Intégration continue');
    expect(line).not.toContain('[object');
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

  describe('robustesse', () => {
    const windowed = () => ({ ...baseConfig(), windowing: { enabled: true, threshold: 50 } });
    const emitRange = (from: number, to: number) => {
      const timeline = internals().timeline;
      timeline.setWindow(new Date(T0 + from * HOUR), new Date(T0 + to * HOUR), { animation: false });
      timeline.emit('rangechanged', { start: new Date(T0 + from * HOUR), end: new Date(T0 + to * HOUR), byUser: false });
    };

    it('dédoublonne les ids et le signale une seule fois en mode dev', () => {
      const warn = spyOn(console, 'warn');
      create(baseConfig(), [task(1), task(2), { ...task(1), label: 'Task 1 bis' }]);
      expect(itemIds().length).toBe(2);
      expect(component.matchedCount).toBe(2);
      component.refresh();
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('n\'émet pas itemClick pour un cluster ou le fond', () => {
      create(baseConfig(), [task(1)]);
      const clicks: unknown[] = [];
      component.itemClick.subscribe(e => clicks.push(e));
      internals().timeline.emit('click', { item: 'cluster:abc', event: undefined });
      internals().timeline.emit('click', { item: null, event: undefined });
      expect(clicks).toEqual([]);
    });

    it('ne renvoie pas à vis-data les items inchangés lors d\'un changement de plage', () => {
      create(windowed(), Array.from({ length: 300 }, (_, i) => task(i + 1)));
      emitRange(0, 20);
      const update = spyOn(internals().items, 'update').and.callThrough();
      emitRange(0, 20);
      expect(update).not.toHaveBeenCalled();
    });

    it('garde l\'item sélectionné chargé quand il sort de la plage', () => {
      create(windowed(), Array.from({ length: 300 }, (_, i) => task(i + 1)));
      emitRange(0, 20);
      internals().timeline.setSelection(5);
      emitRange(200, 220);
      expect(itemIds()).toContain(5);
      expect(itemIds().length).toBeLessThan(60);
    });

    it('masque les lanes vides quand un filtre écarte leurs items, sauf avec hideEmptyGroups: false', () => {
      const config: TimelineProvider<Task> = {
        ...baseConfig(),
        groups: [{ id: 'ci', content: 'CI' }, { id: 'ops', content: 'Ops' }],
        legend: { type: field('kind') },
      };
      create(config, [task(1, 'build', 'ci'), task(2, 'test', 'ops')]);
      component.onOrganizerViewChange({ type: 'sliceSelected', state: { selectedSlices: ['type'] } } as any);
      component.onFilterSelectionChange([['build']]);
      expect(groupIds()).toEqual(['ci']);
      component.onFilterSelectionChange([[]]);
      expect(groupIds().length).toBe(2);

      update({ ...config, organizer: { hideEmptyGroups: false } }, [task(1, 'build', 'ci'), task(2, 'test', 'ops')]);
      component.onFilterSelectionChange([['build']]);
      expect(groupIds().length).toBe(2);
    });

    it('recadre à chaque nouveau jeu de données avec fitOnDataChange, et sur demande avec fit()', () => {
      const config = baseConfig();
      create(config, [task(1), task(2)]);
      const fit = spyOn(internals().timeline, 'fit').and.callThrough();

      update(config, [task(1), task(2), task(3)]);
      expect(fit).not.toHaveBeenCalled();

      update({ ...config, fitOnDataChange: true }, [task(4), task(5)]);
      expect(fit).toHaveBeenCalledTimes(1);

      component.fit();
      expect(fit).toHaveBeenCalledTimes(2);
    });

    it('recalcule depuis les données mutées en place avec refresh()', () => {
      const data = [task(1)];
      create(baseConfig(), data);
      data.push(task(2));
      component.refresh();
      expect(itemIds().length).toBe(2);
    });

    it('recrée la timeline en conservant la plage quand une option est retirée de la config', () => {
      const data = [task(1), task(2)];
      create({ ...baseConfig(), options: { zoomMin: 1000 } }, data);
      const first = internals().timeline;
      first.setWindow(new Date(T0 - 5 * HOUR), new Date(T0 + 30 * HOUR), { animation: false });

      update({ ...baseConfig(), options: { zoomMin: 1000 } }, data);
      expect(internals().timeline).toBe(first);

      update(baseConfig(), data);
      const second = internals().timeline;
      expect(second).not.toBe(first);
      expect(second.getWindow().start.getTime()).toBe(T0 - 5 * HOUR);
      expect(itemIds().length).toBe(2);
    });

    it('fait grandir les items en cours avec inProgress.refreshMs et arrête le timer à la destruction', async () => {
      create({ ...baseConfig(), inProgress: { enabled: true, refreshMs: 20 } }, [task(1, 'build', 'ci', null)]);
      const first = new Date(internals().items.get(1).end).getTime();
      await new Promise(resolve => setTimeout(resolve, 120));
      expect(new Date(internals().items.get(1).end).getTime()).toBeGreaterThan(first);

      fixture.destroy();
      expect(internals().progressTimer).toBeDefined();
      const frozen = new Date(internals().items.get(1).end).getTime();
      await new Promise(resolve => setTimeout(resolve, 80));
      expect(new Date(internals().items.get(1).end).getTime()).toBe(frozen);
    });

    it('annule la saisie en attente quand initialQuery change', async () => {
      const config: TimelineProvider<Task> = { ...baseConfig(), search: { enabled: true, debounceMs: 30 } };
      create(config, [task(1), task(2)]);
      component.onSearchInput('zzz');
      update({ ...config, search: { ...config.search, initialQuery: 'task 1' } }, [task(1), task(2)]);
      await new Promise(resolve => setTimeout(resolve, 100));
      expect(component.searchQuery).toBe('task 1');
      expect(itemIds()).toEqual([1]);
    });

    it('ne laisse pas une promesse rejetée quand le plein écran est refusé', async () => {
      create(baseConfig(), [task(1)]);
      spyOn(FullscreenManager, 'toggle').and.rejectWith(new Error('refusé'));
      await expectAsync(component.toggleFullscreen()).toBeResolved();
    });

    it('rattache les overlays CDK à l’élément plein écran uniquement pendant le plein écran', () => {
      create(baseConfig(), [task(1)]);
      const overlay = TestBed.inject(OverlayContainer).getContainerElement();
      spyOn(FullscreenManager, 'isActive').and.returnValue(true);
      component.onFullscreenChange();
      expect(overlay.parentElement).toBe(root());
      (FullscreenManager.isActive as jasmine.Spy).and.returnValue(false);
      component.onFullscreenChange();
      expect(overlay.parentElement).toBe(document.body);
    });

    it('rétablit la hauteur automatique de la timeline à la sortie du plein écran', () => {
      create({ ...baseConfig(), height: undefined }, [task(1)]);
      spyOn(FullscreenManager, 'isActive').and.returnValue(true);
      component.onFullscreenChange();
      expect(internals().timeline.options.height).toBe('100%');
      (FullscreenManager.isActive as jasmine.Spy).and.returnValue(false);
      component.onFullscreenChange();
      expect(internals().timeline.options.height).toBeUndefined();
    });
  });

  describe('chargement', () => {
    const ranged = (): TimelineProvider<Task> => ({ ...baseConfig(), options: { start: T0, end: T0 + 10 * HOUR } });
    const skeleton = (): HTMLElement | null => root().querySelector('.jqt-timeline-skeleton');
    const visRoot = (): HTMLElement | null => root().querySelector('.vis-timeline');

    async function until(condition: () => boolean, timeout = 3000): Promise<void> {
      const limit = Date.now() + timeout;
      while (!condition() && Date.now() < limit) await new Promise(resolve => setTimeout(resolve, 20));
      fixture.detectChanges();
    }

    it('révèle la timeline sans attendre un redessin extérieur quand la plage est imposée', async () => {
      create(ranged(), [task(1), task(2)]);
      await until(() => visRoot()!.style.visibility === 'visible', 700);
      expect(visRoot()!.style.visibility).toBe('visible');
    });

    it('affiche le squelette jusqu\'au premier dessin des items', async () => {
      create(ranged(), [task(1)]);
      expect(skeleton()).not.toBeNull();
      await until(() => component.showSkeleton === false);
      expect(skeleton()).toBeNull();
      expect(visRoot()!.style.visibility).toBe('visible');
    });

    it('attend la config pendant loading, sans message d\'état vide, puis crée la timeline', async () => {
      TestBed.configureTestingModule({ imports: [TimelineComponent] });
      fixture = TestBed.createComponent(TimelineComponent<Task>);
      component = fixture.componentInstance;
      fixture.componentRef.setInput('loading', true);
      fixture.componentRef.setInput('data', []);
      fixture.detectChanges();
      expect(skeleton()!.textContent).toContain('Chargement des données...');
      expect(root().querySelector('.jqt-timeline-empty')).toBeNull();
      expect(visRoot()).toBeNull();

      fixture.componentRef.setInput('config', ranged());
      fixture.componentRef.setInput('data', [task(1)]);
      fixture.componentRef.setInput('loading', false);
      fixture.detectChanges();
      await until(() => component.showSkeleton === false);
      expect(itemIds()).toEqual([1]);
    });

    it('diffère les gros volumes en affichant d\'abord le squelette, avec les dernières données', async () => {
      const rows = (count: number): Task[] => Array.from({ length: count }, (_, i) => task(i + 1));
      TestBed.configureTestingModule({ imports: [TimelineComponent] });
      fixture = TestBed.createComponent(TimelineComponent<Task>);
      component = fixture.componentInstance;
      component.config = ranged();
      component.data = rows(400);
      let ready = 0;
      component.timelineReady.subscribe(() => ready++);
      fixture.detectChanges();
      expect(skeleton()).not.toBeNull();
      expect(visRoot()).toBeNull();

      fixture.componentRef.setInput('data', rows(401));
      fixture.detectChanges();
      await until(() => component.showSkeleton === false);
      expect(component.matchedCount).toBe(401);
      expect(ready).toBe(1);
    });

    it('réaffiche le squelette avant de recalculer un gros volume quand « Empiler » change', async () => {
      const config: TimelineProvider<Task> = {
        ...ranged(),
        organizer: { enabled: true, showStack: true, groupBy: [{ key: 'kind', label: 'Type', group: field('kind') }], defaultGroupBy: 'kind' },
      };
      create(config, Array.from({ length: 301 }, (_, i) => task(i + 1)));
      await until(() => component.showSkeleton === false);

      component.setStacked(false);
      fixture.detectChanges();
      expect(skeleton()).not.toBeNull();
      expect(groupIds().length).toBe(1);

      await until(() => component.showSkeleton === false);
      expect(groupIds().length).toBe(301);
    });

    it('n\'actualise pas les items en cours pendant qu\'un recalcul est différé', async () => {
      const config: TimelineProvider<Task> = { ...ranged(), inProgress: { enabled: true, refreshMs: 10 } };
      create(config, Array.from({ length: 301 }, (_, i) => task(i + 1, 'build', 'ci', null)));
      await until(() => component.showSkeleton === false);
      spyOn(window, 'requestAnimationFrame').and.returnValue(1);
      component.busy = true;
      const refresh = spyOn(internals(), 'syncData');

      await new Promise(resolve => setTimeout(resolve, 60));
      expect(refresh).not.toHaveBeenCalled();

      component.busy = false;
      await new Promise(resolve => setTimeout(resolve, 60));
      expect(refresh).toHaveBeenCalled();
    });

    it('abandonne le calcul différé à la destruction', async () => {
      create(ranged(), Array.from({ length: 400 }, (_, i) => task(i + 1)));
      let ready = false;
      component.timelineReady.subscribe(() => (ready = true));
      fixture.destroy();
      await new Promise(resolve => setTimeout(resolve, 100));
      expect(ready).toBeFalse();
    });
  });

  describe('boutons de défilement vertical', () => {
    // une ligne par item : la hauteur du contenu dépasse la vue de 300px et permet de défiler
    const rows = () => Array.from({ length: 40 }, (_, i) => `row${i}`);
    const manyRows = (): Task[] => rows().map((lane, i) => task(i + 1, 'build', lane));
    const scrollableConfig = (): TimelineProvider<Task> => ({ ...baseConfig(), groups: rows().map(id => ({ id, content: id })) });
    // évènement émis par vis lors d'un glisser de l'utilisateur
    const userDragsVertically = () => internals().timeline.body.emitter.emit('verticalDrag');
    const scrollTop = () => internals().timeline._getScrollTop();
    const scrollTopMin = () => internals().timeline.props.scrollTopMin;
    // l'utilisateur défile vers le bas de 100px (vis ne redessine pas tout seul)
    const userScrollsDown = () => {
      internals().timeline._setScrollTop(scrollTop() - 100);
      internals().timeline._redraw();
      userDragsVertically();
      fixture.detectChanges();
    };

    async function mountScrollable(): Promise<void> {
      create(scrollableConfig(), manyRows());
      await fixture.whenStable();
      await new Promise(resolve => setTimeout(resolve, 100));
      internals().timeline._redraw();
      fixture.detectChanges();
    }

    it('démarre en haut de la timeline sans afficher de bouton', async () => {
      await mountScrollable();
      expect(scrollTop()).toBe(0);
      expect(component.showScrollTop).toBeFalse();
      expect(component.showScrollBottom).toBeFalse();
    });

    it('n\'affiche pas le bouton « retour en haut » lorsque la timeline est tout en haut', async () => {
      await mountScrollable();
      userDragsVertically();
      fixture.detectChanges();
      expect(component.showScrollTop).toBeFalse();
      expect(component.showScrollBottom).toBeTrue();
    });

    it('affiche le bouton « retour en haut » après un défilement vers le bas', async () => {
      await mountScrollable();
      userScrollsDown();
      expect(component.showScrollTop).toBeTrue();
      expect(component.showScrollBottom).toBeTrue();
      expect(root().querySelector('.jqt-timeline-scroll-nav-btn')).not.toBeNull();
    });

    it('ramène la timeline tout en haut par une animation puis masque le bouton', async () => {
      await mountScrollable();
      userScrollsDown();

      component.scrollToTop();
      await new Promise(resolve => setTimeout(resolve, 600));
      fixture.detectChanges();

      expect(scrollTop()).toBe(0);
      expect(component.showScrollTop).toBeFalse();
      expect(component.showScrollBottom).toBeTrue();
    });

    it('amène la timeline tout en bas par une animation puis masque le bouton « aller en bas »', async () => {
      await mountScrollable();
      userScrollsDown();

      component.scrollToBottom();
      await new Promise(resolve => setTimeout(resolve, 600));
      fixture.detectChanges();

      expect(scrollTop()).toBe(scrollTopMin());
      expect(component.showScrollBottom).toBeFalse();
      expect(component.showScrollTop).toBeTrue();
    });
  });
});
