import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EMPTY, Observable, of, Subject, throwError } from 'rxjs';
import { OrganizerButtonComponent } from './organizer-button.component';
import { ORGANIZER_I18N } from '../organizer-i18n.token';
import { OrganizerButtonEvent, OrganizerConfig, OrganizerSliceState, OrganizerState, OrganizerYField } from '../models';

const baseConfig = (): OrganizerConfig => ({
  fields: [
    { id: 'name', label: 'Nom' },
    { id: 'team', label: 'Équipe' },
    { id: 'hidden', label: 'Caché', visible: false },
  ],
  xFields: [{ id: 'day', label: 'Jour' }, { id: 'app', label: 'Application' }],
  yFields: [
    { id: 'count', label: 'Nombre' },
    { id: 'latency', label: 'Latence', aggregates: [{ id: 'avg', label: 'Moyenne' }, { id: 'max', label: 'Max' }] },
  ],
  groups: [{ id: 'status', label: 'Statut' }, { id: 'app', label: 'Application' }],
  slices: [{ id: 'ok', label: 'OK' }, { id: 'ko', label: 'KO' }],
  chartTypes: [{ id: 'bar', label: 'Barres' }, { id: 'line', label: 'Courbe' }, { id: 'pie', label: 'Camembert', disabled: true }],
  templates: [{ id: 'perf', label: 'Performance', xField: 'app', yField: 'latency', yAggregate: 'max', groupBy: 'status' }],
});

function setup(config: OrganizerConfig = baseConfig(), state?: OrganizerState) {
  const fixture: ComponentFixture<OrganizerButtonComponent> = TestBed.createComponent(OrganizerButtonComponent);
  const component = fixture.componentInstance;
  component.config = config;
  component.state = state;
  fixture.detectChanges();

  const events: OrganizerButtonEvent[] = [];
  const sliceStates: Array<OrganizerSliceState | null> = [];
  component.viewChange.subscribe(e => events.push(e));
  component.sliceStateChange.subscribe(s => sliceStates.push(s));
  const last = () => events.at(-1)!;
  return { fixture, component, events, sliceStates, last };
}

describe('OrganizerButtonComponent', () => {

  beforeEach(() => TestBed.configureTestingModule({
    imports: [OrganizerButtonComponent],
    providers: [provideNoopAnimations()],
  }));

  describe('champs visibles', () => {
    it('sans état, la visibilité vient de la config (visible !== false)', () => {
      const { component } = setup();
      expect(component.isFieldVisible('name')).toBeTrue();
      expect(component.isFieldVisible('hidden')).toBeFalse();
      expect(component.fieldsSummary()).toBe('3/3');
    });

    it('avec un état, la visibilité vient de visibleFields', () => {
      const { component } = setup(baseConfig(), { visibleFields: ['name'] });
      expect(component.isFieldVisible('name')).toBeTrue();
      expect(component.isFieldVisible('team')).toBeFalse();
      expect(component.fieldsSummary()).toBe('1/3');
    });

    it('onFieldToggle ajoute ou retire un champ de visibleFields', () => {
      const { component, last } = setup(baseConfig(), { visibleFields: ['name'] });
      component.onFieldToggle('team', true);
      expect(last().type).toBe('fieldToggled');
      expect(last().state.visibleFields).toEqual(['name', 'team']);

      component.onFieldToggle('name', false);
      expect(last().state.visibleFields).toEqual([]);
    });

    it('sans état, masquer un champ conserve les autres champs visibles par défaut', () => {
      const { component, last } = setup();
      component.onFieldToggle('team', false);
      expect(last().state.visibleFields).toEqual(['name']);
    });

    it('n\'ajoute pas deux fois un champ déjà visible', () => {
      const { component, last } = setup(baseConfig(), { visibleFields: ['name'] });
      component.onFieldToggle('name', true);
      expect(last().state.visibleFields).toEqual(['name']);
    });
  });

  describe('Y multi (un agrégat par champ)', () => {
    const multiConfig = (): OrganizerConfig => ({
      ...baseConfig(),
      yFields: [
        { id: 'count', label: 'Nombre' },
        { id: 'latency', label: 'Latence', multi: true, aggregates: [{ id: 'avg', label: 'Moyenne' }, { id: 'max', label: 'Max' }] },
        { id: 'size', label: 'Taille', multi: true, aggregates: [{ id: 'sum', label: 'Somme' }] },
      ],
    });

    it('activer un champ multi lui donne son premier agrégat sans désactiver les autres', () => {
      const { component, last } = setup(multiConfig(), { selectedYAggregates: { size: 'sum' } });
      component.onYFieldSelect('latency');
      expect(last().type).toBe('ySelected');
      expect(last().state.selectedYAggregates).toEqual({ size: 'sum', latency: 'avg' });
      expect(last().state.selectedY).toBe('latency');
      expect(last().state.selectedYAggregate).toBe('avg');
    });

    it('désactiver un champ multi le retire, le dernier champ actif reste sélectionné', () => {
      const { component, last, events } = setup(multiConfig(), { selectedYAggregates: { latency: 'max', size: 'sum' } });
      component.onYFieldSelect('latency');
      expect(last().state.selectedYAggregates).toEqual({ size: 'sum' });

      component.state = { selectedYAggregates: { size: 'sum' } };
      const before = events.length;
      component.onYFieldSelect('size');
      expect(events.length).toBe(before);
    });

    it('choisir un agrégat d\'un champ multi ne modifie que ce champ', () => {
      const { component, last } = setup(multiConfig(), { selectedYAggregates: { latency: 'avg', size: 'sum' } });
      component.onYAggregateSelect('latency', 'max');
      expect(last().state.selectedYAggregates).toEqual({ latency: 'max', size: 'sum' });
    });

    it('isYActive, isYAggregateActive et le libellé actif suivent selectedYAggregates', () => {
      const { component } = setup(multiConfig(), { selectedYAggregates: { latency: 'max', size: 'sum' } });
      expect(component.isYActive('latency')).toBeTrue();
      expect(component.isYActive('count')).toBeFalse();
      expect(component.isYAggregateActive('latency', 'max')).toBeTrue();
      expect(component.isYAggregateActive('latency', 'avg')).toBeFalse();
      expect(component.activeYLabel()).toBe('Latence · Max + Taille · Somme');
    });
  });

  describe('séries', () => {
    const seriesConfig = (): OrganizerConfig => ({
      ...baseConfig(),
      xFields: undefined,
      yFields: undefined,
      series: [{ id: 'traceCount', label: 'Finalisées' }, { id: 'pending', label: 'En cours' }],
    });

    it('sans X ni Y, les séries seules n\'ouvrent pas le menu Champs', () => {
      const { component } = setup(seriesConfig());
      expect(component.hasChartFields()).toBeFalse();
    });

    it('un Y n\'ouvre un sous-menu de séries qu\'à partir de deux séries rattachées', () => {
      const { component } = setup(seriesConfig());
      const two: OrganizerYField = { id: 'count', label: 'Opérations', series: [{ id: 'traceCount', label: 'Finalisées' }, { id: 'pending', label: 'En cours' }] };
      const one: OrganizerYField = { id: 'size', label: 'Taille', series: [{ id: 'pending', label: 'En cours' }] };
      expect(component.hasYSeriesMenu(two)).toBeTrue();
      expect(component.hasYSeriesMenu(one)).toBeFalse();
    });

    it('onSeriesToggle conserve l\'ordre de la configuration et ne recharge pas', () => {
      const { component, last } = setup(seriesConfig(), { selectedSeries: ['pending'] });
      component.onSeriesToggle('traceCount', true);
      expect(last().type).toBe('seriesToggled');
      expect(last().state.selectedSeries).toEqual(['traceCount', 'pending']);

      component.state = { selectedSeries: ['traceCount', 'pending'] };
      component.onSeriesToggle('pending', false);
      expect(last().state.selectedSeries).toEqual(['traceCount']);
    });
  });

  describe('sélections X / Y / Group by / type de graphique', () => {
    it('X : émet la sélection, ignore une re-sélection identique et normalise un identifiant inconnu', () => {
      const { component, events, last } = setup(baseConfig(), { selectedX: 'day' });
      component.onXFieldSelect('day');
      expect(events.length).toBe(0);

      component.onXFieldSelect('app');
      expect(last().type).toBe('xSelected');
      expect(last().state.selectedX).toBe('app');
      expect(last().source).toBe('user');

      component.onXFieldSelect('ghost');
      expect(last().state.selectedX).toBeUndefined();
    });

    describe('variantes de l\'axe X (options)', () => {
      const withOptions = (): OrganizerConfig => ({
        ...baseConfig(),
        xFields: [
          {
            id: 'day', label: 'Date', options: [
              { id: 'auto', label: 'Automatique' },
              { id: 'date', label: 'Jour' },
              { id: 'hour', label: 'Heure', disabled: true },
            ],
          },
          { id: 'app', label: 'Application' },
        ],
      });

      it('isXOptionActive : la première option est active par défaut', () => {
        const { component } = setup(withOptions(), { selectedX: 'day' });
        expect(component.isXOptionActive('day', 'auto')).toBeTrue();
        expect(component.isXOptionActive('day', 'date')).toBeFalse();
      });

      it('isXOptionActive : suit selectedXOption et reste faux si le X n\'est pas sélectionné', () => {
        const { component } = setup(withOptions(), { selectedX: 'day', selectedXOption: 'date' });
        expect(component.isXOptionActive('day', 'date')).toBeTrue();
        expect(component.isXOptionActive('day', 'auto')).toBeFalse();
        expect(component.isXOptionActive('app', 'auto')).toBeFalse();
      });

      it('onXOptionSelect émet xSelected avec le X et l\'option', () => {
        const { component, last } = setup(withOptions(), { selectedX: 'day' });
        component.onXOptionSelect('day', 'date');
        expect(last().type).toBe('xSelected');
        expect(last().state.selectedX).toBe('day');
        expect(last().state.selectedXOption).toBe('date');
        expect(last().source).toBe('user');
      });

      it('onXOptionSelect ignore l\'option déjà active, désactivée ou inconnue', () => {
        const { component, events } = setup(withOptions(), { selectedX: 'day' });
        component.onXOptionSelect('day', 'auto');
        component.onXOptionSelect('day', 'hour');
        component.onXOptionSelect('day', 'ghost');
        component.onXOptionSelect('app', 'auto');
        expect(events.length).toBe(0);
      });

      it('onXFieldSelect réinitialise selectedXOption lors du changement de X', () => {
        const { component, last } = setup(withOptions(), { selectedX: 'day', selectedXOption: 'date' });
        component.onXFieldSelect('app');
        expect(last().state.selectedX).toBe('app');
        expect(last().state.selectedXOption).toBeUndefined();
      });

      it('activeXLabel ajoute le libellé de l\'option sélectionnée', () => {
        const { component } = setup(withOptions(), { selectedX: 'day', selectedXOption: 'date' });
        expect(component.activeXLabel()).toBe('Date · Jour');
      });
    });

    describe('variantes de Grouper par et de Filtrer par (options)', () => {
      const withMenuOptions = (): OrganizerConfig => ({
        ...baseConfig(),
        xFields: [
          { id: 'date', label: 'Date', options: [{ id: 'hour', label: 'Heure' }, { id: 'day', label: 'Jour' }] },
          { id: 'app', label: 'Application' },
        ],
        groups: [
          { id: 'date', label: 'Date', options: [{ id: 'auto', label: 'Automatique' }, { id: 'day', label: 'Jour' }] },
          { id: 'status', label: 'Statut' },
        ],
        slices: [
          { id: 'date', label: 'Date', options: [{ id: 'auto', label: 'Automatique' }, { id: 'day', label: 'Jour' }] },
          { id: 'ko', label: 'KO' },
        ],
      });

      it('Grouper par : une variante sélectionne le groupe avec son option sans toucher à l\'axe X', () => {
        const { component, last } = setup(withMenuOptions(), { selectedX: 'date', selectedXOption: 'hour' });
        component.onGroupOptionSelect('date', 'day');

        expect(last().type).toBe('groupByOptionSelected');
        expect(last().state.selectedGroupBy).toBe('date');
        expect(last().state.selectedGroupByOption).toBe('day');
        expect(last().state.selectedX).toBe('date');
        expect(last().state.selectedXOption).toBe('hour');
      });

      it('Grouper par : l\'option par défaut est la première, et seulement si le groupe est sélectionné', () => {
        expect(setup(withMenuOptions(), { selectedGroupBy: 'date' }).component.isGroupOptionActive('date', 'auto')).toBeTrue();
        expect(setup(withMenuOptions(), { selectedGroupBy: 'date' }).component.isGroupOptionActive('date', 'day')).toBeFalse();
        expect(setup(withMenuOptions(), {}).component.isGroupOptionActive('date', 'auto')).toBeFalse();
      });

      it('Grouper par : recliquer l\'option active retire le groupe ; une option inconnue ou d\'un groupe sans options est ignorée', () => {
        const active = setup(withMenuOptions(), { selectedGroupBy: 'date', selectedGroupByOption: 'day' });
        active.component.onGroupOptionSelect('date', 'day');
        expect(active.last().type).toBe('groupBySelected');
        expect(active.last().state.selectedGroupBy).toBeUndefined();
        expect(active.last().state.selectedGroupByOption).toBeUndefined();

        const { component, events } = setup(withMenuOptions(), { selectedGroupBy: 'date', selectedGroupByOption: 'day' });
        component.onGroupOptionSelect('date', 'ghost');
        component.onGroupOptionSelect('status', 'day');
        expect(events.length).toBe(0);
      });

      it('libellé de Grouper par : affiche l\'option active', () => {
        expect(setup(withMenuOptions(), { selectedGroupBy: 'date', selectedGroupByOption: 'day' }).component.activeGroupByLabel()).toBe('Date · Jour');
        expect(setup(withMenuOptions(), { selectedGroupBy: 'date' }).component.activeGroupByLabel()).toBe('Date');
      });

      it('Filtrer par : une variante sur un filtre non sélectionné le sélectionne avec cette option', () => {
        const { component, events, last } = setup(withMenuOptions(), { selectedX: 'app' });
        component.onSliceOptionSelect('date', 'day');

        expect(events[0].type).toBe('sliceOptionSelected');
        expect(events[0].state.selectedSliceOptions).toEqual({ date: 'day' });
        expect(last().type).toBe('sliceSelected');
        expect(last().state.selectedSlices).toEqual(['date']);
        expect(last().state.selectedX).toBe('app');
      });

      it('Filtrer par : changer la variante d\'un filtre sélectionné recharge ses tranches sans toucher à l\'axe X', () => {
        const onFetchSliceData = jasmine.createSpy('onFetchSliceData').and.returnValue(of([{ date: '2026-11-03' }]));
        const { component, last } = setup(
          { ...withMenuOptions(), onFetchSliceData, remapSliceSelection: keys => keys },
          { selectedX: 'app', selectedSlices: ['date'] });
        component.onSliceOptionSelect('date', 'day');

        expect(onFetchSliceData).toHaveBeenCalledWith('date');
        expect(last().type).toBe('sliceOptionSelected');
        expect(last().state.selectedSliceOptions).toEqual({ date: 'day' });
        expect(last().state.selectedSlices).toEqual(['date']);
        expect(last().state.selectedX).toBe('app');
      });

      it('Filtrer par : recliquer l\'option active d\'un filtre sélectionné le retire, sans toucher à l\'axe X', () => {
        const { component, last } = setup(withMenuOptions(), { selectedX: 'app', selectedSlices: ['date'], selectedSliceOptions: { date: 'day' } });
        component.onSliceOptionSelect('date', 'day');

        expect(last().type).toBe('sliceSelected');
        expect(last().state.selectedSlices).toEqual([]);
        expect(last().state.selectedX).toBe('app');
      });

      it('Filtrer par : l\'option active suit selectedSliceOptions et reste fausse si le filtre n\'est pas sélectionné', () => {
        expect(setup(withMenuOptions(), { selectedSlices: ['date'], selectedSliceOptions: { date: 'day' } })
          .component.isSliceOptionActive('date', 'day')).toBeTrue();
        expect(setup(withMenuOptions(), { selectedSlices: ['date'], selectedSliceOptions: { date: 'day' } })
          .component.isSliceOptionActive('date', 'auto')).toBeFalse();
        expect(setup(withMenuOptions(), { selectedSliceOptions: { date: 'day' } })
          .component.isSliceOptionActive('date', 'day')).toBeFalse();
      });
    });

    it('Y : sélectionner un champ à agrégats choisit le premier agrégat', () => {
      const { component, last } = setup();
      component.onYFieldSelect('latency');
      expect(last().type).toBe('ySelected');
      expect(last().state.selectedY).toBe('latency');
      expect(last().state.selectedYAggregate).toBe('avg');

      component.onYFieldSelect('count');
      expect(last().state.selectedYAggregate).toBeUndefined();
    });

    it('Y : ignore une re-sélection identique et applique un agrégat précis', () => {
      const { component, events, last } = setup(baseConfig(), { selectedY: 'count' });
      component.onYFieldSelect('count');
      expect(events.length).toBe(0);

      component.onYAggregateSelect('latency', 'max');
      expect(last().state.selectedY).toBe('latency');
      expect(last().state.selectedYAggregate).toBe('max');

      const before = events.length;
      component.state = last().state;
      component.onYAggregateSelect('latency', 'max');
      expect(events.length).toBe(before);
    });

    it('Group by : un second clic sur le même groupe le désactive', () => {
      const { component, last } = setup();
      component.onGroupBySelect('status');
      expect(last().state.selectedGroupBy).toBe('status');

      component.state = last().state;
      component.onGroupBySelect('status');
      expect(last().state.selectedGroupBy).toBeUndefined();
    });

    it('Empiler : visible uniquement avec un groupement actif', () => {
      expect(setup({ ...baseConfig(), showStack: true }).component.showStackToggle()).toBeFalse();
      expect(setup({ ...baseConfig(), showStack: true }, { selectedGroupBy: 'status' }).component.showStackToggle()).toBeTrue();
      expect(setup(baseConfig(), { selectedGroupBy: 'status' }).component.showStackToggle()).toBeFalse();
    });

    it('Empiler : masqué pour les types de graphique non empilables', () => {
      const config = { ...baseConfig(), showStack: true, stackChartTypes: ['column', 'bar'] };
      expect(setup(config, { selectedGroupBy: 'status', selectedChartType: 'column' }).component.showStackToggle()).toBeTrue();
      expect(setup(config, { selectedGroupBy: 'status', selectedChartType: 'line' }).component.showStackToggle()).toBeFalse();
      expect(setup(config, { selectedGroupBy: 'status' }).component.showStackToggle()).toBeFalse();
    });

    it('Empiler : coché par défaut, un clic émet stackToggled et inverse l\'état', () => {
      const { component, events, last } = setup({ ...baseConfig(), showStack: true }, { selectedGroupBy: 'status' });
      expect(component.isStacked()).toBeTrue();

      component.onStackToggle();
      expect(last().type).toBe('stackToggled');
      expect(last().state.stacked).toBeFalse();

      component.state = last().state;
      component.onStackToggle();
      expect(last().state.stacked).toBeTrue();
      expect(events.length).toBe(2);
    });

    it('type de graphique : ignore un type désactivé, inconnu ou déjà actif', () => {
      const { component, events, last } = setup(baseConfig(), { selectedChartType: 'bar' });
      component.onChartTypeSelect('pie');
      component.onChartTypeSelect('ghost');
      component.onChartTypeSelect('bar');
      expect(events.length).toBe(0);

      component.onChartTypeSelect('line');
      expect(last().type).toBe('chartTypeSelected');
      expect(last().state.selectedChartType).toBe('line');
    });

    it('type de graphique : regroupe les types d\'une même section et coche la section active', () => {
      const config = {
        ...baseConfig(),
        chartTypes: [
          { id: 'bar', label: 'Bar', submenu: { id: 'bars', label: 'Barres' } },
          { id: 'line', label: 'Courbe', submenu: { id: 'lines', label: 'Courbes et aires' } },
          { id: 'spline', label: 'Courbe lissée', submenu: { id: 'lines', label: 'Courbes et aires' } },
          { id: 'treemap', label: 'Treemap' }
        ]
      };
      const { component } = setup(config, { selectedChartType: 'spline' });
      const entries = component.chartTypeMenuEntries();
      expect(entries.map(e => e.submenu?.id ?? e.item?.id)).toEqual(['bars', 'lines', 'treemap']);
      expect(entries[1].items?.map(t => t.id)).toEqual(['line', 'spline']);
      expect(component.isChartTypeEntryActive(entries[1])).toBeTrue();
      expect(component.isChartTypeEntryActive(entries[0])).toBeFalse();
    });
  });

  describe('modèles', () => {
    it('applique un modèle et le marque comme sélectionné', () => {
      const { component, last } = setup();
      component.onTemplateSelect('perf');

      expect(last().type).toBe('templateSelected');
      expect(last().state.selectedX).toBe('app');
      expect(last().state.selectedY).toBe('latency');
      expect(last().state.selectedYAggregate).toBe('max');
      expect(last().state.selectedGroupBy).toBe('status');
      expect(last().state.selectedTemplate).toBe('perf');
    });

    it('ignore un modèle inconnu ou une config sans modèle', () => {
      const { component, events } = setup();
      component.onTemplateSelect('ghost');
      expect(events.length).toBe(0);

      const bare = setup({ ...baseConfig(), templates: undefined });
      bare.component.onTemplateSelect('perf');
      expect(bare.events.length).toBe(0);
    });

    it('un changement manuel qui correspond à un modèle le sélectionne automatiquement', () => {
      const { component, last } = setup(baseConfig(), { selectedY: 'latency', selectedYAggregate: 'max', selectedGroupBy: 'status' });
      component.onXFieldSelect('app');
      expect(last().state.selectedTemplate).toBe('perf');
    });
  });

  describe('slices', () => {
    it('ajoute puis retire un slice sélectionné et notifie onSliceClick', () => {
      const onSliceClick = jasmine.createSpy('onSliceClick');
      const { component, last, sliceStates } = setup({ ...baseConfig(), onSliceClick });

      component.onSliceClick('ok');
      expect(last().type).toBe('sliceSelected');
      expect(last().state.selectedSlices).toEqual(['ok']);
      expect(onSliceClick).toHaveBeenCalledTimes(1);
      expect(sliceStates.at(-1)).toBeNull();

      component.state = last().state;
      component.onSliceClick('ok');
      expect(last().state.selectedSlices).toEqual([]);
    });

    it('charge les données du slice avant d\'émettre la sélection', () => {
      const onFetchSliceData = jasmine.createSpy('onFetchSliceData').and.returnValue(of([{ id: 1 }]));
      const { component, last, sliceStates, events } = setup({ ...baseConfig(), onFetchSliceData });

      component.onSliceClick('ko');
      expect(onFetchSliceData).toHaveBeenCalledOnceWith('ko');
      expect(sliceStates.at(-1)).toEqual({ sliceConfigs: [{ title: 'KO', columnKey: 'ko' }], tasks: [{ id: 1 }], filterApplied: false });
      expect(events.length).toBe(1);
      expect(last().state.selectedSlices).toEqual(['ko']);
    });

    it('charge les données de tous les slices sélectionnés et construit une catégorie par colonne', () => {
      const onFetchSliceData = jasmine.createSpy('onFetchSliceData').and.callFake((key: string) =>
        of(key === 'ok' ? [{ ok: 'a' }, { ok: 'b' }] : [{ ko: 'x' }, { ko: null }]));
      const { component, sliceStates } = setup({ ...baseConfig(), onFetchSliceData }, { selectedSlices: ['ok'] });

      component.onSliceClick('ko');
      expect(onFetchSliceData).toHaveBeenCalledWith('ok');
      expect(onFetchSliceData).toHaveBeenCalledWith('ko');
      const state = sliceStates.at(-1)!;
      expect(state.sliceConfigs.map(s => s.columnKey)).toEqual(['ok', 'ko']);
      expect(state.sliceConfigs[0].categories!.map(c => c.key)).toEqual(['a', 'b']);
      expect(state.sliceConfigs[1].categories!.map(c => c.key)).toEqual(['x', '__empty__']);
      expect(state.tasks.length).toBe(4);
    });

    it('multi-slices : accepte aussi les promesses et conserve l\'ordre de sélection', async () => {
      const onFetchSliceData = (key: string) => Promise.resolve([{ [key]: key === 'ok' ? 'a' : 'x' }]);
      const { component, sliceStates } = setup({ ...baseConfig(), onFetchSliceData }, { selectedSlices: ['ko'] });

      component.onSliceClick('ok');
      await Promise.resolve();
      await Promise.resolve();

      expect(sliceStates.at(-1)!.sliceConfigs.map(s => s.columnKey)).toEqual(['ko', 'ok']);
      expect(sliceStates.at(-1)!.tasks).toEqual([{ ko: 'x' }, { ok: 'a' }]);
    });

    it('multi-slices : l\'échec d\'une requête ferme le panneau sans bloquer la sélection', () => {
      const onFetchSliceData = (key: string) => key === 'ko' ? throwError(() => new Error('boom')) as Observable<any[]> : of([{ ok: 'a' }]);
      const { component, last, sliceStates } = setup({ ...baseConfig(), onFetchSliceData }, { selectedSlices: ['ok'] });
      spyOn(console, 'error');

      component.onSliceClick('ko');

      expect(sliceStates.at(-1)).toBeNull();
      expect(last().state.selectedSlices).toEqual(['ok', 'ko']);
    });

    it('multi-slices : retirer un slice recharge uniquement ceux restants', () => {
      const onFetchSliceData = jasmine.createSpy('onFetchSliceData').and.callFake((key: string) => of([{ [key]: key }]));
      const { component, sliceStates } = setup({ ...baseConfig(), onFetchSliceData }, { selectedSlices: ['ok', 'ko'] });

      component.onSliceClick('ko');

      expect(onFetchSliceData.calls.allArgs()).toEqual([['ok']]);
      expect(sliceStates.at(-1)!.sliceConfigs.map(s => s.columnKey)).toEqual(['ok']);
      expect(sliceStates.at(-1)!.sliceConfigs[0].categories).toBeUndefined();
    });

    it('changer l\'option X vide les tranches sélectionnées et notifie le parent par null', () => {
      const onFetchSliceData = jasmine.createSpy('onFetchSliceData').and.returnValue(of([]));
      const config: OrganizerConfig = {
        ...baseConfig(),
        xFields: [{ id: 'date', label: 'Date', options: [{ id: 'hour', label: 'Heure' }, { id: 'day', label: 'Jour' }] }],
        onFetchSliceData,
      };
      const { component, last, sliceStates } = setup(config, { selectedX: 'date', selectedXOption: 'day', selectedSlices: ['ok'] });

      component.onXOptionSelect('date', 'hour');

      expect(last().type).toBe('xSelected');
      expect(last().state.selectedXOption).toBe('hour');
      expect(last().state.selectedSlices).toEqual([]);
      expect(sliceStates).toEqual([null]);
      expect(onFetchSliceData).not.toHaveBeenCalled();
    });

    it('changer le champ X vide aussi les tranches sélectionnées', () => {
      const config: OrganizerConfig = {
        ...baseConfig(),
        xFields: [{ id: 'date', label: 'Date' }, { id: 'app', label: 'Application' }],
      };
      const { component, last, sliceStates } = setup(config, { selectedX: 'date', selectedSlices: ['ok'] });

      component.onXFieldSelect('app');

      expect(last().state.selectedX).toBe('app');
      expect(last().state.selectedSlices).toEqual([]);
      expect(sliceStates).toEqual([null]);
    });

    it('changer l\'option X sans tranche sélectionnée n\'émet pas de changement de tranches', () => {
      const onFetchSliceData = jasmine.createSpy('onFetchSliceData').and.returnValue(of([]));
      const config: OrganizerConfig = {
        ...baseConfig(),
        xFields: [{ id: 'date', label: 'Date', options: [{ id: 'hour', label: 'Heure' }, { id: 'day', label: 'Jour' }] }],
        onFetchSliceData,
      };
      const { component, sliceStates } = setup(config, { selectedX: 'date', selectedXOption: 'day' });

      component.onXOptionSelect('date', 'hour');

      expect(onFetchSliceData).not.toHaveBeenCalled();
      expect(sliceStates).toEqual([]);
    });

    describe('remappage des tranches lors d\'un changement de variante X', () => {
      const dateConfig = (overrides: Partial<OrganizerConfig>): OrganizerConfig => ({
        ...baseConfig(),
        xFields: [
          { id: 'date', label: 'Date', options: [{ id: 'hour', label: 'Heure' }, { id: 'day', label: 'Jour' }] },
          { id: 'app', label: 'Application' },
        ],
        ...overrides,
      });

      it('conserve la sélection convertie et recharge les libellés de la nouvelle granularité', () => {
        let rows: any[] = [{ ok: '2026-11-03' }];
        const remap = jasmine.createSpy('remap').and.returnValue(['11-03 0']);
        const { component, last, sliceStates } = setup(dateConfig({ onFetchSliceData: () => of(rows), remapSliceSelection: remap }));
        component.onSliceClick('ok');
        component.state = { selectedX: 'date', selectedXOption: 'day', selectedSlices: ['ok'] };
        component.sliceFilterValues = { ok: ['2026-11-03'] };
        rows = [{ ok: '11-03 0' }, { ok: '11-03 1' }];

        component.onXOptionSelect('date', 'hour');

        expect(last().type).toBe('xSelected');
        expect(last().state.selectedXOption).toBe('hour');
        expect(last().state.selectedSlices).toEqual(['ok']);
        expect(remap).toHaveBeenCalledOnceWith(['2026-11-03'], ['2026-11-03'], ['11-03 0', '11-03 1']);
        expect(sliceStates.at(-1)!.selectedKeys).toEqual([['11-03 0']]);
      });

      it('ferme le panneau et vide la sélection si la conversion est impossible', () => {
        const remap = jasmine.createSpy('remap').and.returnValue(null);
        const { component, last, sliceStates, events } = setup(
          dateConfig({ onFetchSliceData: () => of([{ ok: '11-03 0' }]), remapSliceSelection: remap }),
          { selectedX: 'date', selectedXOption: 'day', selectedSlices: ['ok'] });
        component.sliceFilterValues = { ok: ['2026-11-03'] };

        component.onXOptionSelect('date', 'hour');

        expect(last().type).toBe('xSelected');
        expect(last().state.selectedSlices).toEqual([]);
        expect(sliceStates).toEqual([null]);
        expect(events.map(e => e.state.selectedSlices)).toEqual([['ok'], []]);
      });

      it('une erreur de rechargement ferme le panneau et vide la sélection', () => {
        const remap = jasmine.createSpy('remap').and.returnValue(['11-03 0']);
        const { component, sliceStates, events } = setup(
          dateConfig({ onFetchSliceData: () => throwError(() => new Error('boom')) as Observable<any[]>, remapSliceSelection: remap }),
          { selectedX: 'date', selectedXOption: 'day', selectedSlices: ['ok'] });
        spyOn(console, 'error');
        component.sliceFilterValues = { ok: ['2026-11-03'] };

        component.onXOptionSelect('date', 'hour');

        expect(remap).not.toHaveBeenCalled();
        expect(sliceStates).toEqual([null]);
        expect(events.map(e => e.state.selectedSlices)).toEqual([['ok'], []]);
      });

      it('un changement de champ X ne tente jamais de remappage', () => {
        const remap = jasmine.createSpy('remap');
        const onFetchSliceData = jasmine.createSpy('onFetchSliceData').and.returnValue(of([]));
        const { component, last, sliceStates } = setup(
          dateConfig({ onFetchSliceData, remapSliceSelection: remap }),
          { selectedX: 'date', selectedXOption: 'day', selectedSlices: ['ok'] });

        component.onXFieldSelect('app');

        expect(remap).not.toHaveBeenCalled();
        expect(onFetchSliceData).not.toHaveBeenCalled();
        expect(last().state.selectedSlices).toEqual([]);
        expect(sliceStates).toEqual([null]);
      });
    });

    it('accepte une promesse et signale une erreur de chargement sans bloquer la sélection', async () => {
      const failing = setup({ ...baseConfig(), onFetchSliceData: () => Promise.reject(new Error('boom')) });
      spyOn(console, 'error');
      failing.component.onSliceClick('ko');
      await Promise.resolve();
      await Promise.resolve();

      expect(failing.sliceStates.at(-1)).toBeNull();
      expect(failing.events.at(-1)?.state.selectedSlices).toEqual(['ko']);
    });

    it('une erreur d\'observable est traitée de la même façon', () => {
      const onFetchSliceData = () => throwError(() => new Error('boom')) as Observable<any[]>;
      const { component, last, sliceStates } = setup({ ...baseConfig(), onFetchSliceData });
      spyOn(console, 'error');
      component.onSliceClick('ko');
      expect(sliceStates.at(-1)).toBeNull();
      expect(last().state.selectedSlices).toEqual(['ko']);
    });

    it('n\'émet rien après la destruction du composant', () => {
      const pending = new Subject<any[]>();
      const { component, fixture, events } = setup({ ...baseConfig(), onFetchSliceData: () => pending });
      component.onSliceClick('ok');
      fixture.destroy();
      pending.next([]);
      expect(events.length).toBe(0);
    });

    it('ignore la réponse d\'un ancien clic arrivée après celle du dernier clic', () => {
      const responses: Subject<any[]>[] = [];
      const { component, sliceStates } = setup({
        ...baseConfig(),
        onFetchSliceData: () => { const s = new Subject<any[]>(); responses.push(s); return s; },
      });
      component.onSliceClick('ok');
      component.onSliceClick('ko');
      responses[1].next([{ id: 'recent' }]);
      responses[0].next([{ id: 'stale' }]);

      expect(sliceStates.at(-1)?.tasks).toEqual([{ id: 'recent' }]);
    });

    it('désélectionner un slice annule la requête en cours', () => {
      const pending = new Subject<any[]>();
      const { component, events, sliceStates } = setup({ ...baseConfig(), onFetchSliceData: () => pending });
      component.onSliceClick('ok');
      component.state = { selectedSlices: ['ok'] };
      component.onSliceClick('ok');
      pending.next([{ id: 'stale' }]);

      expect(events.map(e => e.state.selectedSlices)).toEqual([[]]);
      expect(sliceStates).toEqual([null]);
    });

    it('une réponse tardive n\'est pas appliquée après un changement d\'axe X', () => {
      const pending = new Subject<any[]>();
      const { component, events, sliceStates } = setup(
        { ...baseConfig(), onFetchSliceData: () => pending },
        { selectedX: 'day', selectedSlices: [] },
      );
      component.onSliceClick('ok');
      component.onXFieldSelect('app');
      pending.next([{ id: 'stale' }]);

      expect(events.map(e => e.type)).toEqual(['xSelected']);
      expect(sliceStates.filter(Boolean)).toEqual([]);
    });

    it('une réponse tardive n\'est pas appliquée après un reset', () => {
      const pending = new Subject<any[]>();
      const { component, events, sliceStates } = setup({ ...baseConfig(), onFetchSliceData: () => pending });
      component.onSliceClick('ok');
      component.onReset();
      pending.next([{ id: 'stale' }]);

      expect(events.map(e => e.type)).toEqual(['reset']);
      expect(sliceStates.filter(Boolean)).toEqual([]);
    });

    it('un flux qui émet plusieurs fois ne déclenche qu\'une seule sélection', () => {
      const stream = new Subject<any[]>();
      const { component, events } = setup({ ...baseConfig(), onFetchSliceData: () => stream });
      component.onSliceClick('ok');
      stream.next([{ ok: 'a' }]);
      stream.next([{ ok: 'b' }]);

      expect(events.filter(e => e.type === 'sliceSelected').length).toBe(1);
    });

    it('un flux terminé sans valeur est traité comme une liste vide', () => {
      const { component, last, sliceStates } = setup({ ...baseConfig(), onFetchSliceData: () => EMPTY });
      component.onSliceClick('ok');

      expect(last().state.selectedSlices).toEqual(['ok']);
      expect(sliceStates.at(-1)?.tasks).toEqual([]);
    });
  });

  describe('autres actions', () => {
    it('reset restaure les champs visibles par défaut et vide les sélections', () => {
      const { component, last } = setup(baseConfig(), { selectedX: 'day', selectedY: 'count', selectedGroupBy: 'status', selectedSlices: ['ok'], stacked: false });
      component.onReset();

      expect(last().type).toBe('reset');
      expect(last().state.visibleFields).toEqual(['name', 'team']);
      expect(last().state.selectedX).toBeUndefined();
      expect(last().state.selectedY).toBeUndefined();
      expect(last().state.selectedGroupBy).toBeUndefined();
      expect(last().state.selectedSlices).toEqual([]);
      expect(last().state.stacked).toBeTrue();
    });

    it('switchView bascule entre graphique et tableau et notifie les deux canaux', () => {
      const onSwitch = jasmine.createSpy('onSwitch');
      const { component, last } = setup({ ...baseConfig(), switchView: { currentView: 'chart', onSwitch } });
      component.onSwitchView();
      expect(onSwitch).toHaveBeenCalledOnceWith('table');
      expect(last().type).toBe('viewSwitched');
      expect(last().state.viewMode).toBe('table');

      const table = setup({ ...baseConfig(), switchView: { currentView: 'table', onSwitch } });
      table.component.onSwitchView();
      expect(table.last().state.viewMode).toBe('chart');
    });

    it('les actions d\'export, de copie, de plein écran et de préférences appellent les callbacks', () => {
      const cb = {
        onExport: jasmine.createSpy('onExport'),
        onExportVisual: jasmine.createSpy('onExportVisual'),
        onExportData: jasmine.createSpy('onExportData'),
        onCopyVisual: jasmine.createSpy('onCopyVisual'),
        onToggleFullscreen: jasmine.createSpy('onToggleFullscreen'),
        onPreferencesEdit: jasmine.createSpy('onPreferencesEdit'),
        onPreferencesSave: jasmine.createSpy('onPreferencesSave'),
        onPreferencesClear: jasmine.createSpy('onPreferencesClear'),
      };
      const { component } = setup({ ...baseConfig(), ...cb });
      component.onExport(); component.onExportVisual(); component.onExportData(); component.onCopyVisual();
      component.onToggleFullscreen(); component.onPreferencesEdit(); component.onPreferencesSave(); component.onPreferencesClear();
      Object.values(cb).forEach(spy => expect(spy).toHaveBeenCalledTimes(1));
    });

    it('les actions sans callback ne plantent pas', () => {
      const { component } = setup();
      expect(() => {
        component.onExport(); component.onExportVisual(); component.onExportData(); component.onCopyVisual();
        component.onToggleFullscreen(); component.onPreferencesEdit(); component.onPreferencesSave(); component.onPreferencesClear();
      }).not.toThrow();
    });

    it('visibilité des actions : copie, plein écran, libellé', () => {
      const none = setup().component;
      expect(none.hasActions()).toBeFalse();

      const copyOnly = setup({ ...baseConfig(), showActions: true, onCopyVisual: () => undefined }).component;
      expect(copyOnly.hasActions()).toBeTrue();
      expect(copyOnly.actionsLabel()).toBe('Action');

      const both = setup({ ...baseConfig(), showActions: true, onCopyVisual: () => undefined, onToggleFullscreen: () => undefined }).component;
      expect(both.actionsLabel()).toBe('Actions');

      const hidden = setup({ ...baseConfig(), showActions: true, onCopyVisual: () => undefined, actions: { showCopy: false } }).component;
      expect(hidden.hasActions()).toBeFalse();

      const labelled = setup({ ...baseConfig(), actions: { label: 'Outils' } }).component;
      expect(labelled.actionsLabel()).toBe('Outils');
    });

    it('hasExportSubMenu et hasSwitchView reflètent la config', () => {
      expect(setup().component.hasExportSubMenu()).toBeFalse();
      expect(setup({ ...baseConfig(), onExportData: () => undefined }).component.hasExportSubMenu()).toBeTrue();
      expect(setup().component.hasSwitchView()).toBeFalse();
    });
  });

  describe('libellés actifs', () => {
    it('retourne des libellés lisibles, ou l\'identifiant si inconnu, ou vide', () => {
      const { component } = setup(baseConfig(), {
        selectedX: 'day', selectedY: 'latency', selectedYAggregate: 'max', selectedGroupBy: 'status',
        selectedChartType: 'bar', selectedSlices: ['ok'], selectedTemplate: 'perf',
      });
      expect(component.activeXLabel()).toBe('Jour');
      expect(component.activeYLabel()).toBe('Latence · Max');
      expect(component.activeGroupByLabel()).toBe('Statut');
      expect(component.activeChartTypeLabel()).toBe('Barres');
      expect(component.activeSlicesLabel()).toBe('OK');
      expect(component.activeTemplateLabel()).toBe('Performance');
      expect(component.isYActive('latency')).toBeTrue();
      expect(component.isYAggregateActive('latency', 'max')).toBeTrue();
      expect(component.isYAggregateActive('latency', 'avg')).toBeFalse();
      expect(component.isChartTypeActive('bar')).toBeTrue();

      component.state = { selectedX: 'zzz', selectedSlices: ['ok', 'ko'] };
      expect(component.activeXLabel()).toBe('zzz');
      expect(component.activeSlicesLabel()).toBe('2 sélectionnés');
      component.state = undefined;
      expect(component.activeXLabel()).toBe('');
      expect(component.activeYLabel()).toBe('');
      expect(component.activeSlicesLabel()).toBe('');
    });
  });

  describe('rendu', () => {
    it('n\'écrit rien dans la console lors d\'interactions normales', () => {
      const debug = spyOn(console, 'debug');
      const log = spyOn(console, 'log');
      const { component } = setup(baseConfig(), { selectedX: 'day' });
      component.onXFieldSelect('app');
      component.onYFieldSelect('count');
      component.onGroupBySelect('status');
      component.onSliceClick('ok');
      expect(debug).not.toHaveBeenCalled();
      expect(log).not.toHaveBeenCalled();
    });

    it('affiche le bouton déclencheur du menu', () => {
      const { fixture } = setup();
      expect(fixture.nativeElement.querySelector('button')).not.toBeNull();
    });

    it('affiche les libellés du menu en français par défaut', () => {
      const { fixture } = setup();
      const trigger: HTMLButtonElement = fixture.nativeElement.querySelector('.organizer-btn');
      expect(trigger.getAttribute('aria-label')).toBe('Personnaliser la vue');
      trigger.click();
      fixture.detectChanges();
      const labels = Array.from(document.querySelectorAll('.organizer-menu-label')).map(e => e.textContent?.trim());
      expect(labels).toEqual(jasmine.arrayContaining(['Type', 'Champs', 'Grouper par', 'Filtrer par', 'Template']));
      fixture.destroy();
    });
  });

  describe('internationalisation', () => {
    const french = (): OrganizerConfig => baseConfig();

    it('utilise les libellés fournis par ORGANIZER_I18N et garde le français pour les autres', () => {
      TestBed.configureTestingModule({
        providers: [{ provide: ORGANIZER_I18N, useValue: { customizeView: 'Customize view', menuType: 'Kind', selectedCount: (n: number) => `${n} selected` } }],
      });
      const { fixture, component } = setup(french(), { selectedSlices: ['ok', 'ko'] });
      const trigger: HTMLButtonElement = fixture.nativeElement.querySelector('.organizer-btn');
      expect(trigger.getAttribute('aria-label')).toBe('Customize view');
      expect(component.activeSlicesLabel()).toBe('2 selected');

      trigger.click();
      fixture.detectChanges();
      const labels = Array.from(document.querySelectorAll('.organizer-menu-label')).map(e => e.textContent?.trim());
      expect(labels).toContain('Kind');
      expect(labels).toContain('Champs');
      fixture.destroy();
    });

    it('privilégie le libellé de bouton explicite de la config', () => {
      TestBed.configureTestingModule({ providers: [{ provide: ORGANIZER_I18N, useValue: { customizeView: 'Customize view' } }] });
      const { fixture } = setup({ ...french(), buttonLabel: 'Vue' });
      expect(fixture.nativeElement.querySelector('.organizer-btn').getAttribute('aria-label')).toBe('Vue');
    });
  });
});
