/* Pipeline pur : config + données + réglages de la vue → items et lanes à confier à vis-timeline. */
import type { DataGroup, DataItem } from 'vis-timeline';
import { TimelineGroupDef, TimelineId, TimelineProvider } from '../model/jquery-timeline.model';
import { buildFilterPredicate, filterItemsByRows } from './timeline-filters';
import { applyGroupBy, buildGroupsFromItems, buildTimelineGroups, unstackItems, withGroupTitles } from './timeline-groups';
import { mapTimelineItems } from './timeline-mapper';
import { filterGroupsByItems, filterItemsByQuery } from './timeline-search';
import { TimelineViewState } from './timeline-view-state';

export interface TimelineModel<T> {
  /** Ligne source par identifiant d'item. */
  rows: Map<TimelineId, T>;
  types: Map<TimelineId, string>;
  duplicateIds: TimelineId[];
  hasInProgress: boolean;
  /** Tous les items, rattachés à leur lane. */
  items: DataItem[];
  /** Items après filtres et recherche. */
  shownItems: DataItem[];
  /** `true` si une sélection du panneau « Filtrer par » est active. */
  filtered: boolean;
  /** Lanes du regroupement non empilé ; `null` quand les lanes sont déduites des valeurs de groupe. */
  unstackedGroups: TimelineGroupDef[] | null;
}

export function emptyTimelineModel<T>(): TimelineModel<T> {
  return {
    rows: new Map(), types: new Map(), duplicateIds: [], hasInProgress: false,
    items: [], shownItems: [], filtered: false, unstackedGroups: null,
  };
}

export interface TimelineModelInput<T> {
  config: TimelineProvider<T>;
  data: readonly T[] | null | undefined;
  view: TimelineViewState<T>;
  /** Requête de recherche normalisée. */
  query: string;
  /** Libellé par défaut de la lane des items sans groupe. */
  unknownGroupLabel: string;
}

export function buildTimelineModel<T>({ config, data, view, query, unknownGroupLabel }: TimelineModelInput<T>): TimelineModel<T> {
  const groupBy = view.activeGroupBy(config);
  const mapped = mapTimelineItems(groupBy ? applyGroupBy(config.item, groupBy) : config.item, data, {
    inProgress: config.inProgress,
    legendType: config.legend?.type,
    fields: view.activeFields,
  });
  const unstacked = groupBy && !view.stacked
    ? unstackItems(mapped.items, mapped.rows, groupBy, groupBy.fallbackLabel ?? unknownGroupLabel)
    : null;
  const items = unstacked?.items ?? mapped.items;
  const predicate = buildFilterPredicate(view.filterDefs, view.hiddenFilters, view.filterSelection);
  const filteredItems = filterItemsByRows(items, mapped.rows, predicate);
  return {
    rows: mapped.rows,
    types: mapped.types,
    duplicateIds: mapped.duplicateIds,
    hasInProgress: mapped.hasInProgress,
    items,
    shownItems: query ? filterItemsByQuery(filteredItems, mapped.rows, query, config.search?.searchFields) : filteredItems,
    filtered: predicate !== null,
    unstackedGroups: unstacked?.groups ?? null,
  };
}

/**
 * Lanes du modèle. `hasGroups` indique si la timeline est groupée, même quand la recherche ou les filtres
 * masquent toutes les lanes.
 */
export function buildTimelineLanes<T>(
  model: TimelineModel<T>,
  { config, view, query, unknownGroupLabel }: Omit<TimelineModelInput<T>, 'data'>,
): { hasGroups: boolean; groups: DataGroup[] } {
  const groupBy = view.activeGroupBy(config);
  const defs = groupBy
    ? model.unstackedGroups ?? buildGroupsFromItems(model.items, model.rows, groupBy, groupBy.fallbackLabel ?? unknownGroupLabel)
    : config.groups;
  // `order` explicite : sinon une lane masquée puis réaffichée est placée en bas par vis-timeline.
  const groups = withGroupTitles(buildTimelineGroups(defs)).map((group, order) => ({ order, ...group }));
  const hideBySearch = query !== '' && config.search?.hideEmptyGroups !== false;
  const hideByFilters = model.filtered && config.organizer?.hideEmptyGroups !== false;
  return {
    hasGroups: groups.length > 0,
    groups: hideBySearch || hideByFilters ? filterGroupsByItems(groups, model.shownItems) : groups,
  };
}
