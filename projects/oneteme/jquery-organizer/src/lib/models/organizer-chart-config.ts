import { OrganizerTemplate } from './organizer-config.interface';
import { OrganizerChartItem, OrganizerChartSection } from './organizer-chart-adapter';

export interface OrganizerChartConfig {
  /** Séries tracées ; leur `selected` indique celles affichées (multi-sélection). */
  series?: OrganizerChartSection;
  groups?: OrganizerChartSection;
  indicators?: OrganizerChartSection;
  filters?: OrganizerChartSection;
  templates?: OrganizerTemplate[];
  /** Empilement des séries. Absent = empilé. */
  stacked?: boolean;
}

export enum OrganizerButtonEventType {
  FIELD_TOGGLED = 'fieldToggled',
  SERIES_TOGGLED = 'seriesToggled',
  X_SELECTED = 'xSelected',
  Y_SELECTED = 'ySelected',
  GROUP_BY_SELECTED = 'groupBySelected',
  GROUP_BY_OPTION_SELECTED = 'groupByOptionSelected',
  STACK_TOGGLED = 'stackToggled',
  TEMPLATE_SELECTED = 'templateSelected',
  SLICE_SELECTED = 'sliceSelected',
  SLICE_OPTION_SELECTED = 'sliceOptionSelected',
  CHART_TYPE_SELECTED = 'chartTypeSelected',
  RESET = 'reset',
  VIEW_SWITCHED = 'viewSwitched'
}

export function getSeriesItems(config: OrganizerChartConfig | null | undefined): OrganizerChartItem[] {
  return config?.series?.items ?? [];
}

export function getGroupItems(config: OrganizerChartConfig | null | undefined): OrganizerChartItem[] {
  return config?.groups?.items ?? [];
}

export function getIndicatorItems(config: OrganizerChartConfig | null | undefined): OrganizerChartItem[] {
  return config?.indicators?.items ?? [];
}

export function getFilterItems(config: OrganizerChartConfig | null | undefined): OrganizerChartItem[] {
  return config?.filters?.items ?? [];
}

export function getStackItems(indicator: OrganizerChartItem | undefined): OrganizerChartItem[] {
  return indicator?.extra?.stacks?.items ?? [];
}
