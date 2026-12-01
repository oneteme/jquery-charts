import { InjectionToken } from '@angular/core';

/**
 * Textes de l'interface de jquery-timeline.
 *
 * Fournir `JQTL_I18N` au niveau de l'application (ou d'un composant) pour les localiser :
 *
 * ```ts
 * providers: [{ provide: JQTL_I18N, useValue: { searchPlaceholder: 'Search…', emptyState: 'No data' } }]
 * ```
 *
 * Seules les clés fournies remplacent les défauts français. Les textes du menu Organizer
 * (« Champs », « Grouper par », « Plein écran »...) sont ceux de `@oneteme/jquery-organizer`.
 */
export interface JqtlI18n {
  /** Placeholder de la barre de recherche. */
  searchPlaceholder: string;
  /** Libellé accessible du bouton d'effacement de la recherche. */
  searchClear: string;
  /** Libellé accessible du compteur de résultats de la recherche. */
  searchCount: string;
  /** Libellé accessible du groupe de chips de la légende. */
  legendLabel: string;
  /** Message quand aucune donnée n'est fournie. */
  emptyState: string;
  /** Message quand la recherche ou la légende ne laisse aucun item. */
  noResults: string;
  /** Message après l'enregistrement des préférences. */
  preferencesSaved: string;
  /** Message après la réinitialisation des préférences. */
  preferencesCleared: string;
  /** En-têtes des colonnes de l'export CSV par défaut. */
  exportId: string;
  exportLabel: string;
  exportStart: string;
  exportEnd: string;
  exportGroup: string;
  exportType: string;
}

export const JQTL_I18N_DEFAULTS: JqtlI18n = {
  searchPlaceholder: 'Rechercher...',
  searchClear: 'Effacer la recherche',
  searchCount: 'Résultats',
  legendLabel: 'Types',
  emptyState: 'Aucune donnée',
  noResults: 'Aucun résultat',
  preferencesSaved: 'Vue enregistrée.',
  preferencesCleared: 'Vue réinitialisée.',
  exportId: 'Id',
  exportLabel: 'Libellé',
  exportStart: 'Début',
  exportEnd: 'Fin',
  exportGroup: 'Groupe',
  exportType: 'Type',
};

export const JQTL_I18N = new InjectionToken<Partial<JqtlI18n>>('JQTL_I18N');

/** Fusionne une surcharge partielle sur les défauts ; les valeurs `undefined` sont ignorées. */
export function resolveTimelineI18n(overrides?: Partial<JqtlI18n> | null): JqtlI18n {
  const resolved: JqtlI18n = { ...JQTL_I18N_DEFAULTS };
  for (const key of Object.keys(overrides ?? {}) as (keyof JqtlI18n)[]) {
    const value = overrides![key];
    if (value !== undefined) resolved[key] = value;
  }
  return resolved;
}
