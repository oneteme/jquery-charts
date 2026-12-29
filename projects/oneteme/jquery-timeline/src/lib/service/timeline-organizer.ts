/* Traduction des réglages de la timeline pour le bouton Organizer. */
import type { OrganizerConfig, OrganizerState } from '@oneteme/jquery-organizer';
import { TimelineProvider } from '../model/jquery-timeline.model';
import { TimelineViewState } from './timeline-view-state';

export interface TimelineOrganizerContext {
  isFullscreen: boolean;
  fullscreenSupported: boolean;
  showExport: boolean;
  showPreferences: boolean;
  hasSavedPreferences: boolean;
  onToggleFullscreen(): void;
  onExport(): void;
  onPreferencesSave(): void;
  onPreferencesClear(): void;
}

const toMenuEntry = ({ key, label, icon }: { key: string; label: string; icon?: string }) => ({ id: key, label, icon });

export function buildOrganizerConfig<T>(
  config: TimelineProvider<T>,
  view: TimelineViewState<T>,
  context: TimelineOrganizerContext,
): OrganizerConfig {
  const organizer = config.organizer;
  const menus = organizer?.enabled === true;
  const fullscreen = menus && organizer.fullscreen !== false && context.fullscreenSupported;
  return {
    fields: menus && view.fieldDefs.length ? view.fieldDefs.map(toMenuEntry) : undefined,
    groups: menus && organizer.groupBy?.length ? organizer.groupBy.map(toMenuEntry) : undefined,
    slices: menus && view.filterDefs.length ? view.filterDefs.map(toMenuEntry) : undefined,
    showStack: menus && organizer.showStack === true,
    buttonLabel: organizer?.buttonLabel,
    buttonIcon: organizer?.buttonIcon,
    showButtonIcon: organizer?.showButtonIcon,
    showActions: fullscreen,
    actions: { showCopy: false, showFullscreen: true },
    onToggleFullscreen: fullscreen ? context.onToggleFullscreen : undefined,
    isFullscreen: context.isFullscreen,
    showExport: context.showExport,
    onExport: context.onExport,
    showPreferences: context.showPreferences,
    hasSavedPreferences: context.hasSavedPreferences,
    onPreferencesSave: context.onPreferencesSave,
    onPreferencesClear: context.onPreferencesClear,
  };
}

export function buildOrganizerState<T>(view: TimelineViewState<T>): OrganizerState {
  return {
    visibleFields: view.selectedField ? [view.selectedField] : [],
    selectedGroupBy: view.groupByKey ?? undefined,
    stacked: view.stacked,
    selectedSlices: view.shownFilterKeys,
  };
}
