import type { DataGroup, DataItem, Timeline, TimelineOptions } from 'vis-timeline';
import type { DataProvider } from '@oneteme/jquery-core';

export type TimelineDate = Date | number | string;
export type TimelineId = string | number;
export type TimelineItemKind = 'box' | 'point' | 'range' | 'background';

/** Mapping déclaratif d'une ligne de données vers un item vis-timeline. */
export interface TimelineItemProvider<T = any> {
  /** Identifiant unique de l'item. Par défaut : l'index de la ligne. */
  id?: DataProvider<TimelineId>;
  start: DataProvider<TimelineDate>;
  /** Absent ou `null` : l'item est un point. */
  end?: DataProvider<TimelineDate | null | undefined>;
  content: DataProvider<string | HTMLElement>;
  /** Tooltip au survol. */
  title?: DataProvider<string | HTMLElement | undefined>;
  group?: DataProvider<TimelineId | undefined>;
  type?: DataProvider<TimelineItemKind | undefined>;
  className?: DataProvider<string | undefined>;
  style?: DataProvider<string | undefined>;
}

/** Configuration d'une timeline. */
export interface TimelineProvider<T = any> {
  item: TimelineItemProvider<T>;
  /** Groupes (lanes) vis-timeline. */
  groups?: DataGroup[];
  /** Options vis-timeline, fusionnées sur les valeurs par défaut de la lib. */
  options?: TimelineOptions;
  /** Hauteur CSS du composant (ex. `'400px'`). Par défaut : hauteur de son contenu. */
  height?: string;
}

/** Événement émis sur un item de la timeline. */
export interface TimelineItemEvent<T = any> {
  id: TimelineId;
  /** Ligne source associée à l'item. */
  row: T | undefined;
  /** Événement natif vis-timeline. */
  event: Event | undefined;
}

export interface TimelineRangeEvent {
  start: Date;
  end: Date;
  byUser: boolean;
}

export type TimelineInstance = Timeline;
export type TimelineItem = DataItem;
