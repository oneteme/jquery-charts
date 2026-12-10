import { OrganizerConfig, OrganizerState, OrganizerTemplate } from './organizer-config.interface';
import {
  buildYFields,
  normalizeOrganizerState,
  normalizeTemplateToState,
  resolveMatchingTemplateId,
  resolveYKey,
} from './organizer-utils';
import { TemplateManager } from '../organizer-button/template-manager.utility';

type Cfg = Pick<OrganizerConfig, 'xFields' | 'yFields' | 'groups' | 'slices' | 'templates' | 'chartTypes'>;

const config = (templates: OrganizerTemplate[] = []): Cfg => ({
  xFields: [{ id: 'day', label: 'Jour' }, { id: 'app', label: 'Application' }],
  yFields: [
    { id: 'count', label: 'Nombre' },
    { id: 'latency', label: 'Latence', aggregates: [{ id: 'avg', label: 'Moyenne' }, { id: 'max', label: 'Max' }] },
  ],
  groups: [{ id: 'status', label: 'Statut' }, { id: 'app', label: 'Application' }],
  slices: [{ id: 'ok', label: 'OK' }, { id: 'ko', label: 'KO' }],
  chartTypes: [{ id: 'bar', label: 'Barres' }, { id: 'line', label: 'Courbe' }],
  templates,
});

describe('organizer-utils', () => {

  describe('buildYFields', () => {
    it('regroupe les indicateurs par groupe en conservant l\'ordre de première apparition', () => {
      const fields = buildYFields([
        { id: 'count', label: 'Nombre' },
        { id: 'avg', label: 'Moyenne', group: 'latency' },
        { id: 'size', label: 'Taille' },
        { id: 'max', label: 'Max', group: 'latency' },
        { id: 'p95', label: 'P95', group: 'percentile' },
      ]);

      expect(fields.map(f => f.id)).toEqual(['count', 'latency', 'size', 'percentile']);
      expect(fields[1].aggregates).toEqual([{ id: 'avg', label: 'Moyenne' }, { id: 'max', label: 'Max' }]);
      expect(fields[0].aggregates).toBeUndefined();
    });

    it('conserve un indicateur masqué dans la liste avec le drapeau hidden', () => {
      const fields = buildYFields([
        { id: 'all', label: 'Ruptures', hidden: true },
        { id: 'count', label: 'Nombre' },
      ]);

      expect(fields.map(f => f.id)).toEqual(['all', 'count']);
      expect(fields[0].hidden).toBe(true);
      expect(fields[1].hidden).toBeUndefined();
    });

    it('retourne une liste vide sans indicateur', () => {
      expect(buildYFields([])).toEqual([]);
    });

    it('transmet les séries rattachées à l\'indicateur ou au groupe, sans les ajouter si absentes', () => {
      const pending = { id: 'pending', label: 'En cours' };
      const fields = buildYFields([
        { id: 'count', label: 'Opérations', series: [pending] },
        { id: 'avg', label: 'Moyenne', group: 'latency', series: [pending] },
        { id: 'max', label: 'Max', group: 'latency' },
        { id: 'size', label: 'Taille' },
      ]);

      expect(fields[0].series).toEqual([pending]);
      expect(fields[1].aggregates?.[0].series).toEqual([pending]);
      expect(fields[1].aggregates?.[1].series).toBeUndefined();
      expect(fields[2].series).toBeUndefined();
    });

    it('propage le drapeau multi sur le champ parent d\'un groupe', () => {
      const fields = buildYFields([
        { id: 'avg', label: 'Moyenne', group: 'latency', multi: true },
        { id: 'max', label: 'Max', group: 'latency', multi: true },
        { id: 'count', label: 'Nombre' },
      ]);

      expect(fields.find(f => f.id === 'latency')?.multi).toBeTrue();
      expect(fields.find(f => f.id === 'count')?.multi).toBeUndefined();
    });

    it('un seul indicateur multi rend tout le groupe multi, quel que soit son rang', () => {
      const fields = buildYFields([
        { id: 'avg', label: 'Moyenne', group: 'latency' },
        { id: 'max', label: 'Max', group: 'latency', multi: true },
      ]);

      expect(fields.find(f => f.id === 'latency')?.multi).toBeTrue();
    });

    it('sans indicateur multi, aucun champ ne l\'est', () => {
      const fields = buildYFields([
        { id: 'avg', label: 'Moyenne', group: 'latency' },
        { id: 'max', label: 'Max', group: 'latency' },
      ]);

      expect(fields.find(f => f.id === 'latency')?.multi).toBeUndefined();
    });

    it('un indicateur multi de premier niveau reste un champ multi à lui seul', () => {
      const fields = buildYFields([
        { id: 'traceCount', label: 'Traces', multi: true },
        { id: 'pending', label: 'En attente' },
      ]);

      expect(fields.find(f => f.id === 'traceCount')?.multi).toBeTrue();
      expect(fields.find(f => f.id === 'pending')?.multi).toBeUndefined();
    });
  });

  describe('resolveYKey', () => {
    it('privilégie l\'agrégat, sinon le champ Y', () => {
      expect(resolveYKey('latency', 'avg')).toBe('avg');
      expect(resolveYKey('count', undefined)).toBe('count');
      expect(resolveYKey(undefined, undefined)).toBeUndefined();
    });
  });

  describe('normalizeOrganizerState', () => {
    it('retire les séries absentes de la config et conserve les valides', () => {
      const withSeries = { ...config(), series: [{ id: 'traceCount', label: 'Finalisées' }, { id: 'pending', label: 'En cours' }] };
      const state = normalizeOrganizerState({ selectedSeries: ['pending', 'ghost'] }, withSeries);
      expect(state.selectedSeries).toEqual(['pending']);
    });

    it('retire les sélections absentes de la config', () => {
      const state = normalizeOrganizerState({
        selectedX: 'unknown', selectedGroupBy: 'nope', selectedChartType: 'pie', selectedSlices: ['ok', 'ghost'],
      }, config());

      expect(state.selectedX).toBeUndefined();
      expect(state.selectedGroupBy).toBeUndefined();
      expect(state.selectedChartType).toBeUndefined();
      expect(state.selectedSlices).toEqual(['ok']);
    });

    it('conserve les sélections valides et les champs non gérés (viewMode, visibleFields)', () => {
      const state = normalizeOrganizerState({
        viewMode: 'table', visibleFields: ['a'], selectedX: 'day', selectedGroupBy: 'status', selectedChartType: 'line',
      }, config());

      expect(state.viewMode).toBe('table');
      expect(state.visibleFields).toEqual(['a']);
      expect(state.selectedX).toBe('day');
      expect(state.selectedGroupBy).toBe('status');
      expect(state.selectedChartType).toBe('line');
    });

    it('accepte un état absent', () => {
      const state = normalizeOrganizerState(undefined, config());
      expect(state.selectedSlices).toEqual([]);
      expect(state.selectedX).toBeUndefined();
    });

    it('un champ Y avec agrégats reçoit le premier agrégat par défaut', () => {
      const state = normalizeOrganizerState({ selectedY: 'latency' }, config());
      expect(state.selectedY).toBe('latency');
      expect(state.selectedYAggregate).toBe('avg');
    });

    it('un agrégat valide est conservé, un agrégat inconnu retombe sur le premier', () => {
      expect(normalizeOrganizerState({ selectedY: 'latency', selectedYAggregate: 'max' }, config()).selectedYAggregate).toBe('max');
      expect(normalizeOrganizerState({ selectedY: 'latency', selectedYAggregate: 'zzz' }, config()).selectedYAggregate).toBe('avg');
    });

    it('un identifiant d\'agrégat passé comme Y est remonté vers son champ parent', () => {
      const state = normalizeOrganizerState({ selectedY: 'max' }, config());
      expect(state.selectedY).toBe('latency');
      expect(state.selectedYAggregate).toBe('max');
    });

    it('un champ Y sans agrégat efface l\'agrégat', () => {
      const state = normalizeOrganizerState({ selectedY: 'count', selectedYAggregate: 'avg' }, config());
      expect(state.selectedY).toBe('count');
      expect(state.selectedYAggregate).toBeUndefined();
    });

    it('un Y inconnu est ignoré', () => {
      const state = normalizeOrganizerState({ selectedY: 'ghost' }, config());
      expect(state.selectedY).toBeUndefined();
    });

    describe('Y multi (un agrégat par champ)', () => {
      const multiConfig = (): Cfg => ({
        ...config(),
        yFields: [
          { id: 'count', label: 'Nombre' },
          { id: 'latency', label: 'Latence', multi: true, aggregates: [{ id: 'avg', label: 'Moyenne' }, { id: 'max', label: 'Max' }] },
          { id: 'size', label: 'Taille', multi: true, aggregates: [{ id: 'sum', label: 'Somme' }] },
        ],
      });

      it('conserve un agrégat valide par champ multi actif', () => {
        const state = normalizeOrganizerState({ selectedYAggregates: { latency: 'max', size: 'sum' } }, multiConfig());
        expect(state.selectedYAggregates).toEqual({ latency: 'max', size: 'sum' });
      });

      it('ignore les champs non multi, les champs inconnus et les agrégats invalides', () => {
        const state = normalizeOrganizerState(
          { selectedYAggregates: { count: 'x', latency: 'zzz', ghost: 'avg', size: 'sum' } }, multiConfig()
        );
        expect(state.selectedYAggregates).toEqual({ size: 'sum' });
      });

      it('reste absent quand aucun champ multi n\'est actif', () => {
        expect(normalizeOrganizerState({ selectedYAggregates: { count: 'x' } }, multiConfig()).selectedYAggregates).toBeUndefined();
        expect(normalizeOrganizerState({ selectedY: 'count' }, multiConfig()).selectedYAggregates).toBeUndefined();
      });
    });

    describe('options de l\'axe X', () => {
      const withXOptions = (): Cfg => ({
        ...config(),
        xFields: [
          { id: 'day', label: 'Date', options: [{ id: 'auto', label: 'Automatique' }, { id: 'date', label: 'Jour' }] },
          { id: 'app', label: 'Application' },
        ],
      });

      it('conserve une option appartenant aux options du X sélectionné', () => {
        const state = normalizeOrganizerState({ selectedX: 'day', selectedXOption: 'date' }, withXOptions());
        expect(state.selectedXOption).toBe('date');
      });

      it('écarte une option inconnue ou une option d\'un autre X', () => {
        expect(normalizeOrganizerState({ selectedX: 'day', selectedXOption: 'ghost' }, withXOptions()).selectedXOption).toBeUndefined();
        expect(normalizeOrganizerState({ selectedX: 'app', selectedXOption: 'date' }, withXOptions()).selectedXOption).toBeUndefined();
      });

      it('écarte une option quand le X sélectionné n\'en déclare aucune', () => {
        const state = normalizeOrganizerState({ selectedX: 'app', selectedXOption: 'date' }, withXOptions());
        expect(state.selectedXOption).toBeUndefined();
      });

      it('ne sélectionne pas d\'option par défaut (le composant applique la première)', () => {
        const state = normalizeOrganizerState({ selectedX: 'day' }, withXOptions());
        expect(state.selectedXOption).toBeUndefined();
      });
    });

    describe('options de Grouper par et de Filtrer par', () => {
      const withMenuOptions = (): Cfg => ({
        ...config(),
        groups: [
          { id: 'day', label: 'Date', options: [{ id: 'auto', label: 'Automatique' }, { id: 'date', label: 'Jour' }] },
          { id: 'status', label: 'Statut' },
        ],
        slices: [
          { id: 'ok', label: 'OK', options: [{ id: 'auto', label: 'Automatique' }, { id: 'date', label: 'Jour' }] },
          { id: 'ko', label: 'KO' },
        ],
      });

      it('conserve l\'option d\'un groupe sélectionné si elle appartient à ses options', () => {
        const state = normalizeOrganizerState({ selectedGroupBy: 'day', selectedGroupByOption: 'date' }, withMenuOptions());
        expect(state.selectedGroupByOption).toBe('date');
      });

      it('écarte l\'option d\'un groupe inconnu, inconnue du groupe ou sans groupe sélectionné', () => {
        expect(normalizeOrganizerState({ selectedGroupBy: 'day', selectedGroupByOption: 'ghost' }, withMenuOptions()).selectedGroupByOption).toBeUndefined();
        expect(normalizeOrganizerState({ selectedGroupBy: 'status', selectedGroupByOption: 'date' }, withMenuOptions()).selectedGroupByOption).toBeUndefined();
        expect(normalizeOrganizerState({ selectedGroupByOption: 'date' }, withMenuOptions()).selectedGroupByOption).toBeUndefined();
      });

      it('conserve les options de filtres valides, même sans sélection de filtre', () => {
        const state = normalizeOrganizerState({ selectedSliceOptions: { ok: 'date', ko: 'date', ghost: 'date' } }, withMenuOptions());
        expect(state.selectedSliceOptions).toEqual({ ok: 'date' });
      });

      it('ne produit pas de selectedSliceOptions quand aucune option n\'est valide', () => {
        expect(normalizeOrganizerState({ selectedSliceOptions: { ok: 'ghost' } }, withMenuOptions()).selectedSliceOptions).toBeUndefined();
      });
    });

    it('résout le modèle correspondant à l\'état', () => {
      const templates: OrganizerTemplate[] = [
        { id: 'perf', label: 'Perf', xField: 'day', yField: 'latency', yAggregate: 'avg' },
        { id: 'errors', label: 'Erreurs', xField: 'app', yField: 'count', selectedSlices: ['ko'] },
      ];
      const state = normalizeOrganizerState(
        { selectedX: 'app', selectedY: 'count', selectedSlices: ['ko'] },
        config(templates),
      );
      expect(state.selectedTemplate).toBe('errors');

      const none = normalizeOrganizerState({ selectedX: 'app', selectedY: 'count' }, config(templates));
      expect(none.selectedTemplate).toBeUndefined();
    });
  });

  describe('resolveMatchingTemplateId', () => {
    it('ignore l\'ordre des slices', () => {
      const templates: OrganizerTemplate[] = [{ id: 't', label: 'T', xField: 'day', selectedSlices: ['ok', 'ko'] }];
      const state: OrganizerState = { selectedX: 'day', selectedSlices: ['ko', 'ok'] };
      expect(resolveMatchingTemplateId(templates, state, config(templates))).toBe('t');
    });

    it('retourne undefined sans modèle', () => {
      expect(resolveMatchingTemplateId(undefined, {}, config())).toBeUndefined();
      expect(resolveMatchingTemplateId([], {}, config())).toBeUndefined();
    });

    it('retourne le premier modèle correspondant', () => {
      const templates: OrganizerTemplate[] = [
        { id: 'first', label: '1', xField: 'day' },
        { id: 'second', label: '2', xField: 'day' },
      ];
      expect(resolveMatchingTemplateId(templates, { selectedX: 'day' }, config(templates))).toBe('first');
    });
  });

  describe('normalizeTemplateToState / TemplateManager', () => {
    const template: OrganizerTemplate = {
      id: 'perf', label: 'Perf', xField: 'app', yField: 'latency', yAggregate: 'max', groupBy: 'status', selectedSlices: ['ko', 'ghost'],
    };

    it('applique les champs du modèle sur l\'état courant et marque le modèle', () => {
      const current: OrganizerState = { viewMode: 'chart', visibleFields: ['f'], selectedChartType: 'line', selectedX: 'day' };
      const state = normalizeTemplateToState(template, current, config([template]));

      expect(state.selectedX).toBe('app');
      expect(state.selectedY).toBe('latency');
      expect(state.selectedYAggregate).toBe('max');
      expect(state.selectedGroupBy).toBe('status');
      expect(state.selectedSlices).toEqual(['ko']);
      expect(state.selectedChartType).toBe('line');
      expect(state.viewMode).toBe('chart');
      expect(state.visibleFields).toEqual(['f']);
      expect(state.selectedTemplate).toBe('perf');
    });

    it('conserve la sélection courante pour les champs que le modèle ne définit pas ou qui sont invalides', () => {
      const partial: OrganizerTemplate = { id: 'p', label: 'P', xField: 'ghost' };
      const state = normalizeTemplateToState(partial, { selectedX: 'day', selectedGroupBy: 'status' }, config([partial]));
      expect(state.selectedX).toBe('day');
      expect(state.selectedGroupBy).toBe('status');
    });

    it('TemplateManager délègue à normalizeTemplateToState', () => {
      const cfg = config([template]);
      expect(TemplateManager.applyTemplate(template, undefined, cfg)).toEqual(normalizeTemplateToState(template, undefined, cfg));
    });
  });
});
