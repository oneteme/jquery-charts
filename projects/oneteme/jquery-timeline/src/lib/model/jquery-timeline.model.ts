import type { DataGroup, DataItem, Timeline, TimelineOptions } from 'vis-timeline';
import type { DataProvider } from '@oneteme/jquery-core';

export type TimelineDate = Date | number | string;
export type TimelineId = string | number;
export type TimelineItemKind = 'box' | 'point' | 'range' | 'background';

/** Mapping déclaratif d'une ligne de données vers un item vis-timeline. */
export interface TimelineItemProvider<T = any> {
  /** Identifiant unique de l'item. Par défaut : l'index de la ligne (instable si l'ordre des données change : fournir un id stable). */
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
  /**
   * Intervalle (ms) de rafraîchissement de la fin « maintenant » : les barres en cours grandissent.
   * Sans effet si `end` est une date fixe ; recommandé : 1000 ou plus. Par défaut : aucun rafraîchissement.
   */
  refreshMs?: number;
}

/** Barre verticale posée sur la timeline (`addCustomTime`). */
export interface TimelineCustomTime {
  id: TimelineId;
  time: TimelineDate;
  title?: string;
}

/**
 * Windowing : au-delà de `threshold` items, seuls ceux de la plage visible sont confiés à vis-timeline,
 * et la sélection est recalculée pendant et à la fin de chaque déplacement de la plage.
 * Les items sélectionnés restent toujours chargés.
 */
export interface TimelineWindowingConfig {
  /** Par défaut : `true`. */
  enabled?: boolean;
  /** Nombre d'items à partir duquel le windowing s'applique. Par défaut : 50. */
  threshold?: number;
  /** Marge ajoutée de chaque côté de la plage visible, en ratio de sa largeur. Par défaut : 0.25. */
  padding?: number;
}

/** Champ interrogé par la recherche : clé de la ligne ou fonction qui en extrait un texte. */
export type TimelineSearchField<T = any> = (keyof T & string) | ((row: T) => unknown);

/**
 * Barre de recherche au-dessus de la timeline (même toolbar que jquery-table).
 * La requête peut contenir plusieurs termes : tous doivent être trouvés (dans n'importe quel champ),
 * sans tenir compte de la casse ni des accents.
 */
export interface TimelineSearchConfig<T = any> {
  enabled?: boolean;
  /** Requête appliquée au chargement. */
  initialQuery?: string;
  placeholder?: string;
  /** Délai avant application de la saisie, en ms. Par défaut : 200. */
  debounceMs?: number;
  /** Champs de la ligne source interrogés. Par défaut : `content` et `title` des items. */
  searchFields?: TimelineSearchField<T>[];
  /** Pendant une recherche, masque les groupes sans item correspondant. Par défaut : `true`. */
  hideEmptyGroups?: boolean;
}

/** Type d'item affiché comme chip dans la légende. */
export interface TimelineLegendEntry {
  /** Valeur retournée par `legend.type` pour les lignes concernées. */
  key: string;
  /** Libellé de la chip. Par défaut : `key`. */
  label?: string;
  /** Couleur CSS du point de la chip (ex. `#3b82f6`). Par défaut : couleur neutre du thème. */
  color?: string;
}

/** Légende : une chip par type d'item, cliquable pour masquer / afficher les items du type. */
export interface TimelineLegendConfig<T = any> {
  /** Affiche les chips. Le filtrage par type reste disponible (Organizer, `initialHidden`) même sans chips. */
  enabled?: boolean;
  /** Type de chaque ligne. Une ligne sans type n'est jamais filtrée. */
  type: DataProvider<string | undefined>;
  /** Types connus (libellé, couleur, ordre). Par défaut : types distincts trouvés dans les données. */
  entries?: TimelineLegendEntry[];
  /** Masque les chips des types sans aucune ligne. Par défaut : `true`. */
  hideEmpty?: boolean;
  /** Affiche le nombre de lignes de chaque type. Par défaut : `false`. */
  showCounts?: boolean;
  /** Types masqués au chargement. */
  initialHidden?: string[];
  /** Quand des types sont masqués, masque aussi les groupes sans item restant. Par défaut : `true`. */
  hideEmptyGroups?: boolean;
}

/** Regroupement dynamique proposé par l'Organizer : remplace le groupe de chaque item et génère les lanes. */
export interface TimelineGroupByDef<T = any> {
  key: string;
  label: string;
  icon?: string;
  /** Groupe (lane) de chaque ligne. Une ligne sans groupe reste hors lane. */
  group: DataProvider<TimelineId | undefined>;
  /** Libellé de la lane d'une valeur de groupe. Par défaut : la valeur elle-même. */
  groupLabel?: (value: TimelineId, row: T) => string;
}

/** Bouton Organizer optionnel (nécessite `@oneteme/jquery-organizer`), affiché dans la toolbar. */
export interface TimelineOrganizerConfig<T = any> {
  enabled?: boolean;
  buttonLabel?: string;
  buttonIcon?: string;
  showButtonIcon?: boolean;
  hideMenuValues?: boolean;
  /** Regroupements proposés (« Grouper par »). Le menu « Champs » reprend les types de `legend`. */
  groupBy?: TimelineGroupByDef<T>[];
  /** Regroupement actif au chargement. */
  defaultGroupBy?: string;
  /** Action plein écran dans le menu. Par défaut : `true` (si le navigateur le supporte). */
  fullscreen?: boolean;
}

/** Export CSV des items affichés (après légende et recherche), déclenché depuis le menu de l'Organizer. */
export interface TimelineExportConfig<T = any> {
  enabled?: boolean;
  /** Nom du fichier. Par défaut : `'timeline.csv'`. */
  filename?: string;
  /** Colonnes calculées depuis la ligne source. Par défaut : id, libellé, début, fin, groupe, type. */
  columns?: TimelineExportColumn<T>[];
}

export interface TimelineExportColumn<T = any> {
  header: string;
  value: (row: T) => unknown;
}

/** Mémorise dans le localStorage les types masqués et le regroupement (menu « Préférences » de l'Organizer). */
export interface TimelinePreferencesConfig {
  enabled?: boolean;
  /** Identifiant stable de cette timeline (clé localStorage). */
  id: string;
}

/** Configuration d'une timeline. */
export interface TimelineProvider<T = any> {
  item: TimelineItemProvider<T>;
  search?: TimelineSearchConfig<T>;
  legend?: TimelineLegendConfig<T>;
  organizer?: TimelineOrganizerConfig<T>;
  /** Ajoute « Exporter » au menu ; le bouton Organizer est affiché même sans `organizer.enabled`. */
  export?: TimelineExportConfig<T>;
  /** Ajoute « Préférences » au menu ; le bouton Organizer est affiché même sans `organizer.enabled`. */
  preferences?: TimelinePreferencesConfig;
  windowing?: TimelineWindowingConfig;
  /** Groupes (lanes) ; hiérarchie via `parent`. */
  groups?: TimelineGroupDef[];
  inProgress?: TimelineInProgressConfig;
  customTimes?: TimelineCustomTime[];
  /** Recadre la vue sur tous les items à chaque nouveau jeu de `data` (sinon : au premier chargement seulement ; voir aussi `fit()`). */
  fitOnDataChange?: boolean;
  /**
   * Options vis-timeline, fusionnées sur les valeurs par défaut de la lib
   * (ex. `cluster`, `xss`, `zoomMin`, ...). Une option retirée d'une config à l'autre est réinitialisée
   * (la timeline est recréée en conservant la plage visible).
   */
  options?: TimelineOptions;
  /** Hauteur CSS du composant (ex. `'400px'`). Par défaut : hauteur de son contenu. */
  height?: string;
  /** Textes propres à cette timeline, prioritaires sur `JQTL_I18N`. */
  labels?: TimelineLabels;
}

export interface TimelineLabels {
  /** Message quand aucune donnée n'est fournie. */
  empty?: string;
  /** Message quand la recherche ou la légende ne laisse aucun item. */
  noResults?: string;
}

/** Événement émis sur un item de la timeline (les clics sur un cluster ou sur le fond ne sont pas émis). */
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
