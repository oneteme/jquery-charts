import { OrganizerButtonEvent, OrganizerConfig, OrganizerIconFontSet, OrganizerSeriesField, OrganizerState, OrganizerSubmenu, OrganizerUnifiedState, OrganizerViewSlice, OrganizerXField, OrganizerXOption } from './organizer-config.interface';
import { buildYFields, normalizeOrganizerState, resolveYKey, sameSlices } from './organizer-utils';
import { UnitConfig } from '@oneteme/jquery-core';
import { OrganizerChartConfig, getGroupItems, getIndicatorItems, getFilterItems, getStackItems, getSeriesItems } from './organizer-chart-config';

export { OrganizerChartConfig, getGroupItems, getIndicatorItems, getFilterItems, getStackItems, getSeriesItems } from './organizer-chart-config';

interface OrganizerIconFields {
  icon?: string;
  iconFontSet?: OrganizerIconFontSet;
  iconSvg?: string;
}

export interface OrganizerChartItem {
  key: string;
  selected: boolean;
  menu: { label: string } & OrganizerIconFields;
  unit?: string | UnitConfig;
  jquery?: {
    value: (s?: string) => string;
    buildAlias: (s?: string) => string;
    buildName?: (item: any, value?: string) => string;
    buildColor?: (value?: string) => string;
  };
  group?: string;
  /** Indicateur absent du menu Axe Y (ex. indicateur unique du graphique) ; il reste celui tracé. */
  hidden?: boolean;
  /**
   * Séries rattachées à l'indicateur (clés de `series`). Elles s'affichent sous l'indicateur dans l'Axe Y, en cases
   * à cocher à partir de deux ; un indicateur à une seule série la trace toujours lorsqu'il est actif.
   */
  series?: string[];
  /**
   * Indicateur activable avec les autres `multi` de son Axe Y (un agrégat par groupe, cf. `OrganizerState.selectedYAggregates`).
   * Sans groupe, l'indicateur est `multi` à lui seul : il s'ajoute aux autres indicateurs de premier niveau `multi`.
   */
  multi?: boolean;
  /** Pile portée par l'indicateur seul : appliquée aux séries, absente de l'axe X et de « Grouper par ». */
  implicit?: boolean;
  /**
   * Sous-menu de « Grouper par » / « Filtrer par ». `itemLabel` remplace le libellé de l'entrée dans ces menus
   * sans modifier celui de l'axe X (ex. empilement « Statut » affiché « Valeur » sous le sous-menu « Statut »).
   */
  submenu?: OrganizerSubmenu & { itemLabel?: string };
  extra?: {
    stacks?: { optional: boolean; items: OrganizerChartItem[] };
    [key: string]: any;
  };
}

export interface OrganizerChartSection {
  optional: boolean;
  items: OrganizerChartItem[];
}

export interface OrganizerChartBridgeOptions {
  onFetchSliceData?: OrganizerConfig['onFetchSliceData'];
  onExportVisual?: () => void;
  onExportData?: () => void;
  switchView?: OrganizerConfig['switchView'];
  /**
   * Formatage optionnel des valeurs d'un champ, résolu à partir de sa clé : appliqué aux tranches (filtre)
   * et aux libellés d'un empilement issu d'un groupe (ex. « Date » en pile). `menu` distingue « Grouper par »
   * (`'group'`) de « Filtrer par » (`'slice'`), qui peuvent avoir un découpage différent pour un même champ.
   */
  resolveSliceDisplay?: (filterKey: string, menu: 'group' | 'slice') => Pick<OrganizerViewSlice, 'formatLabel' | 'compareKeys'> | undefined;
  /**
   * Variantes optionnelles (sous-menu) résolues à partir de la clé d'un champ : appliquées à l'axe X, à « Grouper par »
   * et à « Filtrer par », qui partagent ainsi le même découpage (ex. « Date » : Automatique, Heure, Jour…).
   */
  resolveXOptions?: (groupKey: string) => OrganizerXOption[] | undefined;
  /** Conversion des sélections de slices lors d'un changement de variante de l'axe X. */
  remapSliceSelection?: OrganizerConfig['remapSliceSelection'];
  /** Affiche l'option « Empiler » dans « Grouper par ». */
  showStack?: boolean;
}

export interface OrganizerChartBinding {
  config: OrganizerConfig;
  state: OrganizerState;
}

export interface OrganizerChartEventResult {
  binding: OrganizerChartBinding;
  shouldRefetch: boolean;
}

export function chartConfigToOrganizer(
  chartConfig: OrganizerChartConfig | null | undefined,
  options: OrganizerChartBridgeOptions = {}
): OrganizerConfig {
  if (!chartConfig) {
    return {};
  }

  const { onFetchSliceData, onExportVisual, onExportData, switchView, resolveSliceDisplay, resolveXOptions, remapSliceSelection, showStack } = options;

  const indicators = getIndicatorItems(chartConfig);
  const activeIndicator = indicators.find(i => i.selected);

  const baseXFields: OrganizerXField[] = getGroupItems(chartConfig)
    .filter(g => !_isSynthetic(g))
    .map(g => {
      const xOptions = resolveXOptions?.(g.key);
      return {
        id: g.key,
        label: g.menu.label || g.key,
        ...iconFields(g.menu),
        ...(xOptions?.length ? { options: xOptions } : {}),
      };
    });

  const seriesItems = getSeriesItems(chartConfig);
  const seriesByKey = new Map(seriesItems.map(s => [s.key, s] as [string, OrganizerChartItem]));
  const toSeriesFields = (keys: string[] | undefined): OrganizerSeriesField[] =>
    (keys ?? []).flatMap(key => {
      const s = seriesByKey.get(key);
      return s ? [{ id: s.key, label: s.menu.label || s.key, ...iconFields(s.menu) }] : [];
    });

  const yFields = buildYFields(
    indicators.map(i => ({
      id: i.key,
      label: i.menu.label || i.key,
      group: i.group,
      hidden: i.hidden,
      multi: i.multi,
      series: toSeriesFields(i.series),
    }))
  );

  const stackItems = getStackItems(activeIndicator).filter((s: OrganizerChartItem) => !_isSynthetic(s));
  const stackFields = stackItems
    .filter((s: OrganizerChartItem) => !s.implicit)
    .map((s: OrganizerChartItem) => ({ id: s.key, label: s.menu.label || s.key, ...iconFields(s.menu) }));

  const seenKeys = new Set<string>();
  const mergedGroupFields = [...baseXFields, ...stackFields].filter(f => {
    if (seenKeys.has(f.id)) return false;
    seenKeys.add(f.id);
    return true;
  });

  const sourceItems = new Map<string, OrganizerChartItem>(
    [...getGroupItems(chartConfig), ...stackItems].map(i => [i.key, i] as [string, OrganizerChartItem])
  );
  const menuFields: OrganizerXField[] = mergedGroupFields.map(f => {
    const submenu = sourceItems.get(f.id)?.submenu;
    return submenu
      ? { ...f, label: submenu.itemLabel ?? f.label, submenu: { id: submenu.id, label: submenu.label, ...iconFields(submenu) } }
      : f;
  });

  return {
    xFields: menuFields,
    yFields,
    groups: menuFields,
    series: seriesItems.map(s => ({ id: s.key, label: s.menu.label || s.key, ...iconFields(s.menu) })),
    slices: getFilterItems(chartConfig).map(f => {
      const sliceOptions = resolveXOptions?.(f.key);
      return {
        id: f.key,
        label: f.menu.label || f.key,
        ...iconFields(f.menu),
        ...(f.submenu ? { submenu: { id: f.submenu.id, label: f.submenu.label, ...iconFields(f.submenu) } } : {}),
        ...(sliceOptions?.length ? { options: sliceOptions } : {}),
        ...resolveSliceDisplay?.(f.key, 'slice')
      } as OrganizerViewSlice;
    }),
    templates: chartConfig.templates,
    showReset: false,
    onFetchSliceData,
    ...(remapSliceSelection ? { remapSliceSelection } : {}),
    showExport: !!(onExportVisual || onExportData),
    onExportVisual,
    onExportData,
    switchView,
    showStack,
  };
}

export function chartConfigToState(chartConfig: OrganizerChartConfig | null | undefined): OrganizerState {
  if (!chartConfig) {
    return {};
  }

  const indicators = getIndicatorItems(chartConfig);
  const activeIndicator = indicators.find(i => i.selected);
  const activeStack = getStackItems(activeIndicator).find((s: OrganizerChartItem) => s.selected);
  const activeGroup = getGroupItems(chartConfig).find(g => g.selected);
  const activeSlices = getFilterItems(chartConfig).filter(f => f.selected);
  const indicatorGroup = activeIndicator?.group;
  const selectedYAggregates: Record<string, string> = {};
  for (const indicator of indicators) {
    const multiKey = indicator.selected ? multiYKey(indicators, indicator) : undefined;
    if (multiKey !== undefined) {
      selectedYAggregates[multiKey] = indicator.key;
    }
  }

  const state = {
    selectedX: activeGroup?.key,
    selectedY: indicatorGroup ?? activeIndicator?.key,
    selectedYAggregate: indicatorGroup ? activeIndicator?.key : undefined,
    selectedYAggregates: Object.keys(selectedYAggregates).length ? selectedYAggregates : undefined,
    selectedGroupBy: activeStack?.key,
    selectedSlices: activeSlices.map(f => f.key),
    selectedSeries: chartConfig.series ? getSeriesItems(chartConfig).filter(s => s.selected).map(s => s.key) : undefined,
    stacked: chartConfig.stacked,
  };
  const organizerConfig = chartConfigToOrganizer(chartConfig);
  return normalizeOrganizerState(state, organizerConfig);
}

export function buildOrganizerChartBinding(
  chartConfig: OrganizerChartConfig | null | undefined,
  options: OrganizerChartBridgeOptions = {},
  seriesMemory?: string[]
): OrganizerChartBinding {
  const state = chartConfigToState(chartConfig);
  if (chartConfig?.series) {
    state.selectedSeries = seriesMemory ?? state.selectedSeries;
    _applySeriesSelection(state.selectedSeries ?? [], chartConfig);
  }
  return {
    config: chartConfigToOrganizer(chartConfig, options),
    state
  };
}

export function chartConfigToUnifiedState(
  chartConfig: OrganizerChartConfig | null | undefined,
  viewMode: 'chart' | 'table' = 'chart'
): OrganizerUnifiedState {
  const state = chartConfigToState(chartConfig);
  return {
    viewMode,
    dimension: state.selectedX,
    metric: resolveYKey(state.selectedY, state.selectedYAggregate),
    metricAggregate: state.selectedYAggregate,
    breakdown: state.selectedGroupBy,
    filters: state.selectedSlices,
  };
}

export function applyOrganizerEventToChart(
  event: OrganizerButtonEvent,
  chartConfig: OrganizerChartConfig | null | undefined,
  options: Pick<OrganizerChartBridgeOptions, 'resolveSliceDisplay'> = {}
): void {
  if (!chartConfig) {
    return;
  }

  const state = event.state;
  _cleanSynthetics(chartConfig);
  if (state.selectedX !== undefined) _applyXSelection(state.selectedX, chartConfig);
  if (state.selectedY !== undefined || state.selectedYAggregates !== undefined) {
    _applyYSelection(state.selectedY, state.selectedYAggregate, state.selectedYAggregates, chartConfig);
  }
  const effectiveGroupBy = state.selectedGroupBy !== state.selectedX ? state.selectedGroupBy : undefined;
  // Un changement d'axe Y sans empilement explicite conserve la pile mémorisée de l'indicateur (restaurée à son retour).
  if (effectiveGroupBy !== undefined || event.type !== 'ySelected') {
    _applyGroupBySelection(effectiveGroupBy, chartConfig, options.resolveSliceDisplay);
  }
  if (state.selectedSlices !== undefined) _applySliceSelection(state.selectedSlices, chartConfig);
  if (state.selectedSeries !== undefined) _applySeriesSelection(state.selectedSeries, chartConfig);
  if (state.stacked !== undefined) chartConfig.stacked = state.stacked;
  event.resolvedYUnit = resolveYUnit(chartConfig, event.state.selectedY, event.state.selectedYAggregate);
}

export function handleOrganizerChartEvent(
  event: OrganizerButtonEvent,
  chartConfig: OrganizerChartConfig | null | undefined,
  currentBinding: OrganizerChartBinding | undefined,
  options: OrganizerChartBridgeOptions = {}
): OrganizerChartEventResult {
  if (event.type === 'viewSwitched') {
    return {
      binding: {
        config: chartConfigToOrganizer(chartConfig, options),
        state: { ...event.state }
      },
      shouldRefetch: false
    };
  }

  applyOrganizerEventToChart(event, chartConfig, options);

  // Les séries sont toutes chargées : changer leur sélection ne demande aucun rechargement.
  if (event.type === 'seriesToggled') {
    return {
      binding: {
        config: chartConfigToOrganizer(chartConfig, options),
        state: { ...event.state }
      },
      shouldRefetch: false
    };
  }

  if (event.type === 'ySelected' || event.type === 'templateSelected') {
    // La mémoire des séries vient de l'état de l'événement : les séries d'un indicateur inactif ne sont pas tracées.
    const binding = buildOrganizerChartBinding(chartConfig, options, event.state.selectedSeries);
    if (event.type === 'ySelected') {
      binding.state = normalizeOrganizerState(
        {
          ...binding.state,
          selectedXOption: event.state.selectedXOption,
          selectedGroupByOption: event.state.selectedGroupByOption,
          selectedSliceOptions: event.state.selectedSliceOptions,
        },
        binding.config
      );
    }
    return { binding, shouldRefetch: true };
  }

  if (event.type === 'groupByOptionSelected' || event.type === 'sliceOptionSelected') {
    const slicesChanged = event.type === 'sliceOptionSelected'
      && !sameSlices(currentBinding?.state.selectedSlices ?? [], event.state.selectedSlices ?? []);
    return {
      binding: {
        config: chartConfigToOrganizer(chartConfig, options),
        state: { ...event.state }
      },
      shouldRefetch: event.type === 'groupByOptionSelected' || slicesChanged
    };
  }

  // Une nouvelle option de l'axe X peut changer l'affichage des tranches (libellés, tri) : la config est alors recalculée.
  const xOptionChanged = event.type === 'xSelected' && event.state.selectedXOption !== currentBinding?.state.selectedXOption;
  const keepConfig = !xOptionChanged && !!currentBinding?.config;
  // Les tranches conservées (remappées) déclenchent elles-mêmes le rechargement via le panneau, une fois la sélection convertie.
  const slicesKept = event.type === 'xSelected' && !!event.state.selectedSlices?.length;
  return {
    binding: {
      config: keepConfig ? currentBinding!.config : chartConfigToOrganizer(chartConfig, options),
      state: event.state
    },
    shouldRefetch: event.type !== 'sliceSelected' && !slicesKept
  };
}

export function resolveYUnit(
  chartConfig: OrganizerChartConfig | null | undefined,
  selectedY: string | undefined,
  selectedYAggregate: string | undefined
): string | UnitConfig | undefined {
  if (!chartConfig || !selectedY) return undefined;
  const actualKey = resolveYKey(selectedY, selectedYAggregate);
  return getIndicatorItems(chartConfig).find(i => i.key === actualKey)?.unit;
}

const _syntheticItems = new WeakSet<OrganizerChartItem>();

function _makeSynthetic(item: OrganizerChartItem): OrganizerChartItem {
  _syntheticItems.add(item);
  return item;
}

function _isSynthetic(item: OrganizerChartItem): boolean {
  return _syntheticItems.has(item);
}

function iconFields(source: OrganizerIconFields | undefined): OrganizerIconFields {
  return {
    ...(source?.icon ? { icon: source.icon } : {}),
    ...(source?.iconFontSet ? { iconFontSet: source.iconFontSet } : {}),
    ...(source?.iconSvg ? { iconSvg: source.iconSvg } : {}),
  };
}

function _cleanSynthetics(chartConfig: OrganizerChartConfig): void {
  if (chartConfig.groups?.items) {
    chartConfig.groups.items = chartConfig.groups.items.filter(g => !_isSynthetic(g));
  }
  if (chartConfig.indicators?.items) {
    chartConfig.indicators.items.forEach(ind => {
      if (ind.extra?.stacks?.items) {
        ind.extra.stacks.items = ind.extra.stacks.items.filter((s: OrganizerChartItem) => !_isSynthetic(s));
      }
    });
  }
}

function _applyXSelection(selectedX: string, chartConfig: OrganizerChartConfig): void {
  const groupItems = getGroupItems(chartConfig);
  const isGroupItem = groupItems.some(g => g.key === selectedX);
  if (isGroupItem) {
    groupItems.forEach(g => { g.selected = g.key === selectedX; });
    return;
  }
  const indicators = getIndicatorItems(chartConfig);
  const allStacks: OrganizerChartItem[] = indicators.flatMap(i => getStackItems(i));
  const stackItem = allStacks.find(s => s.key === selectedX);
  if (stackItem) {
    groupItems.forEach(g => { g.selected = false; });
    groupItems.push(_makeSynthetic({
      key: stackItem.key,
      selected: true,
      menu: stackItem.menu,
      jquery: stackItem.jquery
        ? { value: () => stackItem.jquery!.value(), buildAlias: () => stackItem.jquery!.buildAlias() }
        : undefined,
    }));
  }
}

function _applyYSelection(
  selectedY: string | undefined,
  selectedYAggregate: string | undefined,
  selectedYAggregates: Record<string, string> | undefined,
  chartConfig: OrganizerChartConfig
): void {
  const actualKey = resolveYKey(selectedY, selectedYAggregate);
  const indicators = getIndicatorItems(chartConfig);
  indicators.forEach(i => {
    const multiKey = multiYKey(indicators, i);
    i.selected = multiKey !== undefined
      ? selectedYAggregates?.[multiKey] === i.key
      : i.key === actualKey;
  });
}

/**
 * Clé de la sélection `multi` d'un indicateur : son groupe Axe Y, ou son propre id s'il est seul dans l'Axe Y.
 * `undefined` si l'indicateur n'est pas `multi`. L'opt-in se fait dans la config, jamais par défaut.
 */
function multiYKey(indicators: OrganizerChartItem[], indicator: OrganizerChartItem): string | undefined {
  if (indicator.group) return isMultiGroup(indicators, indicator.group) ? indicator.group : undefined;
  return indicator.multi ? indicator.key : undefined;
}

function isMultiGroup(indicators: OrganizerChartItem[], group: string): boolean {
  return indicators.some(i => i.group === group && i.multi);
}

/** Libellé d'une valeur d'empilement : formaté si un formateur est résolu pour la clé du groupe, sinon brut. */
function _formatStackValue(
  groupKey: string,
  value: string,
  resolveSliceDisplay: OrganizerChartBridgeOptions['resolveSliceDisplay']
): string {
  const formatLabel = resolveSliceDisplay?.(groupKey, 'group')?.formatLabel;
  return formatLabel ? formatLabel(String(value)) : String(value);
}

function _applyGroupBySelection(
  effectiveGroupBy: string | undefined,
  chartConfig: OrganizerChartConfig,
  resolveSliceDisplay: OrganizerChartBridgeOptions['resolveSliceDisplay']
): void {
  for (const target of _groupByTargets(chartConfig)) {
    _applyGroupByToIndicator(effectiveGroupBy, target, chartConfig, resolveSliceDisplay);
  }
}

/** Indicateurs recevant le regroupement : tous les `multi` sélectionnés, sinon l'indicateur sélectionné. */
function _groupByTargets(chartConfig: OrganizerChartConfig): OrganizerChartItem[] {
  const indicators = getIndicatorItems(chartConfig);
  const multiSelected = indicators.filter(i => i.selected && multiYKey(indicators, i) !== undefined);
  if (multiSelected.length) return multiSelected;
  const active = indicators.find(i => i.selected);
  return active ? [active] : [];
}

function _applyGroupByToIndicator(
  effectiveGroupBy: string | undefined,
  activeIndicator: OrganizerChartItem,
  chartConfig: OrganizerChartConfig,
  resolveSliceDisplay: OrganizerChartBridgeOptions['resolveSliceDisplay']
): void {
  const stackItems: OrganizerChartItem[] = getStackItems(activeIndicator);
  if (effectiveGroupBy === undefined) {
    stackItems.forEach(s => { s.selected = !!s.implicit; });
    return;
  }
  const isStackItem = stackItems.some(s => s.key === effectiveGroupBy);
  if (isStackItem) {
    stackItems.forEach(s => { s.selected = s.key === effectiveGroupBy; });
    return;
  }
  const groupItem = getGroupItems(chartConfig).find(g => g.key === effectiveGroupBy);
  if (groupItem) {
    stackItems.forEach(s => { s.selected = false; });
    if (!activeIndicator.extra) {
      activeIndicator.extra = { stacks: { optional: true, items: [] } };
    } else if (!activeIndicator.extra.stacks) {
      activeIndicator.extra.stacks = { optional: true, items: [] };
    }
    activeIndicator.extra.stacks.items.push(_makeSynthetic({
      key: groupItem.key,
      selected: true,
      menu: groupItem.menu,
      jquery: groupItem.jquery ? {
        value: () => groupItem.jquery!.value(),
        buildAlias: () => groupItem.jquery!.buildAlias(),
        // Résolu au moment du rendu : le formateur suit la granularité courante (ex. « Jour » puis « Heure »).
        buildName: (_item: any, value: string) => _formatStackValue(groupItem.key, value, resolveSliceDisplay),
      } : undefined,
    }));
  } else {
    stackItems.forEach(s => { s.selected = false; });
  }
}

function _applySliceSelection(selectedSlices: string[], chartConfig: OrganizerChartConfig): void {
  getFilterItems(chartConfig).forEach(f => { f.selected = selectedSlices.includes(f.key); });
}

/**
 * Séries tracées : une série est tracée si un indicateur actif la porte et que
 * - cet indicateur n'a qu'une série (toujours tracée, sans case), ou
 * - la série est cochée dans `memory`, le choix utilisateur, conservé même lorsque l'indicateur est inactif.
 * Une série non rattachée à un indicateur garde sa sélection de configuration.
 */
function _applySeriesSelection(memory: string[], chartConfig: OrganizerChartConfig): void {
  const indicators = getIndicatorItems(chartConfig);
  const attached = new Set(indicators.flatMap(i => i.series ?? []));
  getSeriesItems(chartConfig).filter(s => attached.has(s.key)).forEach(s => {
    s.selected = indicators.some(i =>
      i.selected && !!i.series?.includes(s.key) && (i.series.length === 1 || memory.includes(s.key))
    );
  });
}

