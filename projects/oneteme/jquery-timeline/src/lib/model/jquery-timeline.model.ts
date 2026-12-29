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

/** Type d'item : libellé et ordre dans le filtre « Type ». */
export interface TimelineLegendEntry {
  /** Valeur retournée par `legend.type` pour les lignes concernées. */
  key: string;
  /** Libellé de la valeur dans le panneau de filtres. Par défaut : `key`. */
  label?: string;
}

/**
 * Types d'items : alimente le filtre « Type » du panneau « Filtrer par ».
 * Les lignes sans type ne sont jamais filtrées (ex. `session-stage` ou `log` d'inspect-app).
 */
export interface TimelineLegendConfig<T = any> {
  /** Type de chaque ligne. */
  type: DataProvider<string | undefined>;
  /** Clé du filtre (clé des préférences, de `initialFilters` et de `filtersChange`). Par défaut : `'type'`. */
  key?: string;
  /** Titre du filtre. Par défaut : texte `filterType` de `JQTL_I18N` (« Type »). */
  label?: string;
  icon?: string;
  /** Types connus (libellé et ordre d'affichage). Les autres types trouvés dans les données suivent, par ordre alphabétique. */
  entries?: TimelineLegendEntry[];
}

/** Valeur d'un filtre : les lignes dont la valeur est vide (`null`, `undefined`, `''`) forment la catégorie « Vide ». */
export type TimelineFilterValue = string | number | boolean | null | undefined;

/** Filtre proposé dans le panneau « Filtrer par » : une section par filtre, une valeur distincte par choix. */
export interface TimelineFilterDef<T = any> {
  /** Identifiant stable : clé dans les préférences, `initialFilters` et `filtersChange`. */
  key: string;
  label: string;
  icon?: string;
  /** Valeur filtrée de chaque ligne (le second argument n'est pas significatif : valeur calculée depuis la ligne seule). */
  value: DataProvider<TimelineFilterValue>;
  /** Libellé affiché pour une valeur ; la valeur brute reste utilisée pour filtrer. */
  formatLabel?: (raw: string) => string;
  /** Ordre d'affichage des valeurs brutes. Par défaut : ordre alphabétique. */
  compareKeys?: (a: string, b: string) => number;
  /** Une seule valeur sélectionnable à la fois. Par défaut : `false`. */
  singleSelect?: boolean;
  /** Les lignes sans valeur ne sont jamais filtrées et n'ont pas de catégorie « Vide ». Par défaut : `false`. */
  keepEmpty?: boolean;
  /** Filtre jamais affiché au chargement, même avec une sélection initiale ; il reste activable depuis le menu « Filtrer par ». */
  hidden?: boolean;
}

/** Valeur d'un champ accompagnée de son propre libellé (ex. « Schéma » ou « Nom » selon la ligne). */
export interface TimelineLabelledValue {
  label: string;
  value: unknown;
}

/**
 * Champ affiché dans le libellé et / ou le tooltip des items (menu « Champs », sélection unique).
 * Le champ sélectionné remplace le contenu de l'item ; si la valeur est vide pour une ligne, le contenu d'origine (icône, libellé) est conservé.
 */
export interface TimelineFieldDef<T = any> {
  /** Identifiant stable (préférences). */
  key: string;
  /** Libellé du menu « Champs ». */
  label: string;
  icon?: string;
  /**
   * Valeur affichée ; les valeurs vides (`null`, `undefined`, `''`) sont ignorées.
   * Peut renvoyer un {@link TimelineLabelledValue} pour que le libellé du tooltip dépende de la ligne.
   */
  value: DataProvider<unknown | TimelineLabelledValue>;
  /** Champ sélectionné au chargement (un seul). Par défaut : le premier champ. */
  visible?: boolean;
  /**
   * Où la valeur est affichée : `'label'` (contenu de l'item), `'tooltip'` (ligne « libellé : valeur ») ou `'both'`.
   * Par défaut : `'both'`.
   */
  target?: 'label' | 'tooltip' | 'both';
}

/** Lane en cours de tri d'un regroupement dynamique. */
export interface TimelineGroupSortEntry<T = any> {
  /** Valeur de groupe (identifiant de la lane). */
  value: TimelineId;
  /** Libellé de la lane. */
  label: string;
  /** Première ligne rencontrée pour cette valeur. */
  row: T | undefined;
  /** Début le plus récent (ms) parmi les items de la lane. */
  latestStart: number;
}

/** Regroupement dynamique proposé par l'Organizer : remplace le groupe de chaque item et génère les lanes. */
export interface TimelineGroupByDef<T = any> {
  key: string;
  label: string;
  icon?: string;
  /** Groupe (lane) de chaque ligne. Une ligne sans groupe est placée dans la lane « non renseigné » (sauf les items `background`, qui couvrent toutes les lanes). */
  group: DataProvider<TimelineId | undefined>;
  /** Libellé de la lane d'une valeur de groupe. Par défaut : la valeur elle-même. */
  groupLabel?: (value: TimelineId, row: T) => string;
  /**
   * Ordre des lanes. Par défaut : libellé en ordre naturel croissant. La lane « non renseigné » reste toujours en dernier.
   * Sans effet quand « Empiler » est décoché : les lanes suivent alors l'ordre chronologique.
   */
  sortGroups?: (a: TimelineGroupSortEntry<T>, b: TimelineGroupSortEntry<T>) => number;
  /** Libellé de la lane des lignes sans groupe. Par défaut : texte `groupUnknown` de `JQTL_I18N`. */
  fallbackLabel?: string;
}

/** Panneau « Filtrer par », affiché à gauche de la timeline. */
export interface TimelineFilterPanelConfig {
  /** Panneau replié au chargement. Par défaut : `false`. */
  collapsed?: boolean;
  /** Affiche le nombre de lignes de chaque valeur. Par défaut : `true`. */
  showCounts?: boolean;
}

/** Bouton Organizer optionnel (nécessite `@oneteme/jquery-organizer`), affiché dans la toolbar. */
export interface TimelineOrganizerConfig<T = any> {
  enabled?: boolean;
  buttonLabel?: string;
  buttonIcon?: string;
  showButtonIcon?: boolean;
  hideMenuValues?: boolean;
  /** Informations affichées dans les items (menu « Champs »). */
  fields?: TimelineFieldDef<T>[];
  /** Regroupements proposés (« Grouper par »). */
  groupBy?: TimelineGroupByDef<T>[];
  /** Regroupement actif au chargement. */
  defaultGroupBy?: string;
  /** Par défaut `true` : un clic sur le regroupement actif le retire. `false` : ce clic ne change rien. */
  allowUngroup?: boolean;
  /** Affiche l'option « Empiler » dans « Grouper par », quand un regroupement est actif. Par défaut : `false`. */
  showStack?: boolean;
  /**
   * Par défaut `true` : les items d'un même groupe partagent une lane. `false` : une lane par item,
   * nommée d'après son groupe, dans l'ordre chronologique.
   */
  defaultStacked?: boolean;
  /** Filtres proposés (« Filtrer par »). Le filtre « Type » défini par `legend` vient en premier, sauf si une entrée de même clé est listée ici : il prend alors sa position. */
  filters?: TimelineFilterDef<T>[];
  /** Valeurs sélectionnées au chargement, par clé de filtre. Un filtre sélectionné ici est affiché (et coché dans l'Organizer) ; sans sélection, le panneau reste masqué. */
  initialFilters?: Record<string, string[]>;
  filterPanel?: TimelineFilterPanelConfig;
  /** Quand un filtre est actif, masque aussi les groupes sans item restant. Par défaut : `true`. */
  hideEmptyGroups?: boolean;
  /** Action plein écran dans le menu. Par défaut : `true` (si le navigateur le supporte). */
  fullscreen?: boolean;
}

/** Export CSV des items affichés (après filtres et recherche), déclenché depuis le menu de l'Organizer. */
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

/** Mémorise dans le localStorage les filtres, les champs et le regroupement (menu « Préférences » de l'Organizer). */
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
  /** Libellé accessible du squelette de chargement. */
  loading?: string;
  /** Message quand aucune donnée n'est fournie. */
  empty?: string;
  /** Message quand la recherche ou les filtres ne laissent aucun item. */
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
