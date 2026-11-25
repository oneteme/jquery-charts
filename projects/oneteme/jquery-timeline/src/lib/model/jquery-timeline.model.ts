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

/** Groupe (lane) déclaré à plat ; `parent` permet de construire une hiérarchie sans gérer `nestedGroups` à la main. */
export interface TimelineGroupDef extends Omit<DataGroup, 'id'> {
  id: TimelineId;
  /** Identifiant du groupe parent. Un parent inconnu est ignoré (le groupe devient racine). */
  parent?: TimelineId;
  /** Niveau d'indentation. Calculé depuis `parent` si absent. */
  treeLevel?: number;
}

/** Items sans fin (`end` nul) : affichés comme des plages qui courent jusqu'à `end`. */
export interface TimelineInProgressConfig {
  enabled: boolean;
  /** Fin appliquée aux items en cours. Par défaut : `'now'` (instant de la synchronisation des données). */
  end?: TimelineDate | 'now';
  /** Classe CSS ajoutée aux items en cours. Par défaut : `in-progress`. */
  className?: string;
}

/** Barre verticale posée sur la timeline (`addCustomTime`). */
export interface TimelineCustomTime {
  id: TimelineId;
  time: TimelineDate;
  title?: string;
}

/** Configuration d'une timeline. */
export interface TimelineProvider<T = any> {
  item: TimelineItemProvider<T>;
  /** Groupes (lanes) ; hiérarchie via `parent`. */
  groups?: TimelineGroupDef[];
  inProgress?: TimelineInProgressConfig;
  customTimes?: TimelineCustomTime[];
  /**
   * Options vis-timeline, fusionnées sur les valeurs par défaut de la lib
   * (ex. `cluster`, `xss`, `zoomMin`, ...).
   */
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
