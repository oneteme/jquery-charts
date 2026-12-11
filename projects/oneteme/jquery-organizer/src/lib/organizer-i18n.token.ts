import { InjectionToken } from '@angular/core';

/**
 * Labels de l'interface utilisateur de jquery-organizer (menu `organizer-button` et panneau `slice-panel`).
 *
 * Fournir ce token au niveau du module ou du composant racine pour localiser
 * ou personnaliser les textes de la bibliothèque en un seul endroit :
 *
 * ```ts
 * providers: [
 *   { provide: ORGANIZER_I18N, useValue: { menuFields: 'Fields', menuGroupBy: 'Group by' } }
 * ]
 * ```
 *
 * Tous les champs sont optionnels : seul ce que vous fournissez écrase les
 * valeurs par défaut françaises.
 */
export interface OrganizerI18n {
  /** Libellé accessible et infobulle du bouton lorsqu'il n'a pas de `buttonLabel`. */
  customizeView: string;
  /** Entrée de menu « Type » (type de graphique). */
  menuType: string;
  /** Entrée de menu « Champs ». */
  menuFields: string;
  /** Entrée de menu « Grouper par ». */
  menuGroupBy: string;
  /** Entrée de menu « Filtrer par ». */
  menuSliceBy: string;
  /** Entrée de menu « Template ». */
  menuTemplate: string;
  /** Titre du bloc de l'axe horizontal dans le menu Champs. */
  axisX: string;
  /** Titre du bloc de l'axe vertical dans le menu Champs. */
  axisY: string;
  /** Case d'un champ Y `multi` : l'affiche ou le retire du graphique, en tête de son sous-menu d'agrégats. */
  showYField: string;
  /** Option « Empiler » du sous-menu « Grouper par ». */
  stack: string;
  /** Libellé du sous-menu d'actions quand copie et plein écran sont proposés. */
  actions: string;
  /** Libellé du sous-menu d'actions quand une seule action est proposée. */
  action: string;
  /** Action « Copier » le visuel. */
  copy: string;
  /** Action « Plein écran ». */
  fullscreen: string;
  /** Action pour quitter le plein écran. */
  exitFullscreen: string;
  /** Entrée « Exporter ». */
  export: string;
  /** Sous-entrée d'export du visuel (image). */
  exportVisual: string;
  /** Sous-entrée d'export des données. */
  exportData: string;
  /** Entrée de menu « Préférences ». */
  preferences: string;
  /** Préférences : activer le mode édition. */
  preferencesEdit: string;
  /** Préférences : enregistrer la configuration. */
  preferencesSave: string;
  /** Préférences : effacer la configuration enregistrée. */
  preferencesClear: string;
  /** Entrée « Réinitialiser la vue ». */
  resetView: string;
  /** Bascule vers la vue tableau. */
  viewTable: string;
  /** Bascule vers la vue graphique. */
  viewChart: string;
  /** Valeur affichée quand plusieurs filtres sont sélectionnés. Reçoit leur nombre. */
  selectedCount: (count: number) => string;
  /** Titre du bouton pour déplier le panneau de filtres. */
  expandFilterTitle: string;
  /** Titre du bouton pour replier le panneau de filtres. */
  collapseFilterTitle: string;
  /** Titre du panneau de filtres. Reçoit le nombre de blocs de filtres. */
  filterPanelTitle: (count: number) => string;
  /** Titre par défaut d'un bloc de filtre sans `title`. */
  filterBlockDefaultTitle: string;
  /** Message dans un bloc de filtre sans catégorie. */
  filterEmptyState: string;
  /** Libellé accessible du bouton qui retire un filtre dynamique. Reçoit le titre du filtre. */
  removeFilter: (title: string) => string;
  /** Libellé de la catégorie regroupant les valeurs vides. */
  emptyCategory: string;
}

/** Valeurs par défaut (français). */
export const ORGANIZER_I18N_DEFAULTS: OrganizerI18n = {
  customizeView: 'Personnaliser la vue',
  menuType: 'Type',
  menuFields: 'Champs',
  menuGroupBy: 'Grouper par',
  menuSliceBy: 'Filtrer par',
  menuTemplate: 'Template',
  axisX: 'Axe horizontal — X',
  axisY: 'Axe vertical — Y',
  showYField: 'Afficher ce champ',
  stack: 'Empiler',
  actions: 'Actions',
  action: 'Action',
  copy: 'Copier',
  fullscreen: 'Plein écran',
  exitFullscreen: 'Quitter le plein écran',
  export: 'Exporter',
  exportVisual: 'Visuel',
  exportData: 'Données',
  preferences: 'Préférences',
  preferencesEdit: 'Éditer',
  preferencesSave: 'Sauvegarder',
  preferencesClear: 'Réinitialiser',
  resetView: 'Réinitialiser la vue',
  viewTable: 'Tableau',
  viewChart: 'Graphique',
  selectedCount: (count) => `${count} sélectionnés`,
  expandFilterTitle: 'Déplier le filtre',
  collapseFilterTitle: 'Replier le filtre',
  filterPanelTitle: (count) => count > 1 ? 'Filtres' : 'Filtre',
  filterBlockDefaultTitle: 'Filtrer',
  filterEmptyState: 'Aucune donnée',
  removeFilter: (title) => `Supprimer le filtre ${title}`,
  emptyCategory: 'Vide',
};

/**
 * Token d'injection pour surcharger tout ou partie des labels de jquery-organizer.
 * Accepte un `Partial<OrganizerI18n>` — seules les clés fournies écrasent les défauts.
 */
export const ORGANIZER_I18N = new InjectionToken<Partial<OrganizerI18n>>('ORGANIZER_I18N');

export function resolveOrganizerI18n(overrides?: Partial<OrganizerI18n> | null): OrganizerI18n {
  return overrides ? { ...ORGANIZER_I18N_DEFAULTS, ...overrides } : ORGANIZER_I18N_DEFAULTS;
}
