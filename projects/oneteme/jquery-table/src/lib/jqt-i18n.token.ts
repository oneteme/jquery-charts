import { InjectionToken } from '@angular/core';

/**
 * Labels de l'interface utilisateur de jquery-table.
 *
 * Fournir ce token au niveau du module ou du composant racine pour localiser
 * ou personnaliser tous les textes de la bibliothèque en un seul endroit :
 *
 * ```ts
 * providers: [
 *   { provide: JQT_I18N, useValue: { searchPlaceholder: 'Search…', emptyState: 'No data' } }
 * ]
 * ```
 *
 * Tous les champs sont optionnels : seul ce que vous fournissez écrase les
 * valeurs par défaut françaises.
 */
export interface JqtI18n {
  /** Placeholder de la barre de recherche. */
  searchPlaceholder: string;
  /** Infobulle de la loupe : rappelle la syntaxe de la recherche. */
  searchSyntaxHint: string;
  /** Message quand la recherche ne trouve aucune ligne. */
  searchNoResults: (query: string) => string;
  /** Label de l'action qui efface la recherche depuis le message « aucun résultat ». */
  searchClear: string;
  /** Infobulle signalant les colonnes lazy non chargées, donc absentes de la recherche. */
  searchLazyHint: (columns: string[]) => string;
  /** Titre du bloc d'aide à la syntaxe, affiché sous le message « aucun résultat ». */
  searchSyntaxTitle: string;
  /** Règles de syntaxe affichées sous le message « aucun résultat » : exemple (code) et explication. */
  searchSyntaxRules: { code: string; text: string }[];
  /** Mots (en plus de `cellEmpty`) qui cherchent une cellule vide en recherche libre ou après `colonne:`. Par défaut : aucun, `null` et `vide` se cherchent comme texte. */
  searchEmptyAliases: string[];
  /** Titre du bouton pour déplier le panneau de filtres. */
  expandFilterTitle: string;
  /** Titre du bouton pour replier le panneau de filtres. */
  collapseFilterTitle: string;
  /** Label du sous-menu "Champs" dans View. */
  viewMenuFields: string;
  /** Label du sous-menu "Group by" dans View. */
  viewMenuGroupBy: string;
  /** Label du sous-menu "Slice by" dans View. */
  viewMenuSliceBy: string;
  /** Label affiché quand aucune option n'est sélectionnée (groupe, slice). */
  viewNoneSelected: string;
  /** Label "Trier :" dans la barre de groupe. */
  groupSortLabel: string;
  /** Tooltip tri ascendant. */
  groupSortAsc: string;
  /** Tooltip tri descendant. */
  groupSortDesc: string;
  /** Bouton de critère de tri par nom. */
  groupSortByKey: string;
  /** Bouton de critère de tri par volume. */
  groupSortByCount: string;
  /** Tooltip tri par volume ascendant. */
  groupSortCountAsc: string;
  /** Tooltip tri par volume descendant. */
  groupSortCountDesc: string;
  /** Label "Lignes par groupe" dans le sélecteur de taille de groupe. */
  groupRowsPerGroup: string;
  /** Option "Toutes" (afficher toutes les lignes sans pagination de groupe). */
  groupShowAll: string;
  /** Libellé de l'en-tête du groupe des lignes sans valeur pour la colonne de regroupement. */
  groupEmpty: string;
  /** Message quand le groupe dépasse le nombre maximal autorisé. Reçoit le nombre de groupes. */
  groupTooMany: (count: number) => string;
  /** Label du bouton de réessai pour une colonne lazy en erreur. */
  lazyRetry: string;
  /** Tooltip du bouton de réessai. */
  lazyErrorTitle: string;
  /** Tooltip de l'icône d'erreur dans le menu View > Champs. */
  lazyErrorMenuTitle: string;
  /** Valeur affichée dans une cellule vide (null / undefined / ''). */
  cellEmpty: string;
  /** Message quand le tableau est vide. */
  emptyState: string;
  /** Message pendant le chargement (`[isLoading]="true"`). */
  loadingState: string;
  /** Titre du panneau de filtres latéral. Reçoit le nombre de blocs de filtres actifs. */
  filterPanelTitle: (count: number) => string;
  /** Titre par défaut d'un bloc de filtre sans `title` configuré. */
  filterBlockDefaultTitle: string;
  /** Message dans un bloc de filtre sans catégories correspondantes. */
  filterEmptyState: string;
  /** Label du bouton d'export CSV. */
  exportButtonLabel: string;
  /** Label du menu Préférences dans View. */
  preferencesMenuLabel: string;
  /** Sous-item : activer le mode édition. */
  preferencesEdit: string;
  /** Sous-item : enregistrer la config. */
  preferencesSave: string;
  /** Sous-item : effacer la config. */
  preferencesClear: string;
  /** Message de confirmation après enregistrement. */
  preferencesSavedMessage: string;
  /** Message de confirmation après effacement. */
  preferencesClearedMessage: string;
  /** Tooltip du bouton de validation du mode édition. */
  preferencesConfirmEdit: string;
  /** Titre de la barre affichée pendant le mode édition. */
  preferencesEditTitle: string;
  /** Aide affichée pendant le mode édition. */
  preferencesEditHint: string;
  /** Label du bouton qui termine le mode édition. */
  preferencesEditDone: string;
  /** Label du bouton qui annule les changements du mode édition (ordre et largeurs des colonnes). */
  preferencesEditCancel: string;
}

/** Valeurs par défaut (français). Toutes les propriétés sont garanties non nulles. */
const SEARCH_SYNTAX_TITLE = 'Recherche avancée';
const SEARCH_SYNTAX_RULES: { code: string; text: string }[] = [
  { code: 'mot1 mot2', text: 'tous doivent être présents' },
  { code: '"expression exacte"', text: 'la phrase complète' },
  { code: '--mot', text: 'exclut les lignes qui contiennent mot' },
  { code: 'colonne:valeur', text: 'limite à une colonne, clé ou libellé, espaces permis (ex. temps de réponse:40ms)' },
  { code: 'colonne:"valeur avec espaces"', text: 'valeur entre guillemets' },
  { code: 'N/A', text: 'cellules vides ; entre guillemets, le mot est cherché tel quel' },
  { code: 'colonne:""', text: 'cellules vides de cette colonne ; --colonne:"" pour les cellules renseignées' },
];

export const JQT_I18N_DEFAULTS: JqtI18n = {
  searchPlaceholder: 'Rechercher...',
  searchSyntaxHint: [
    `${SEARCH_SYNTAX_TITLE} :`,
    ...SEARCH_SYNTAX_RULES.map(rule => `• ${rule.code} : ${rule.text}`),
  ].join('\n'),
  searchNoResults: (query) => `Aucun résultat pour « ${query} »`,
  searchClear: 'Effacer la recherche',
  searchLazyHint: (columns) => `Colonne(s) non chargée(s), ignorée(s) par la recherche : ${columns.join(', ')}`,
  searchSyntaxTitle: SEARCH_SYNTAX_TITLE,
  searchSyntaxRules: SEARCH_SYNTAX_RULES,
  searchEmptyAliases: [],
  expandFilterTitle: 'Déplier le filtre',
  collapseFilterTitle: 'Replier le filtre',
  viewMenuFields: 'Champs',
  viewMenuGroupBy: 'Grouper par',
  viewMenuSliceBy: 'Filtrer par',
  viewNoneSelected: 'Aucun',
  groupSortLabel: 'Trier :',
  groupSortAsc: 'A → Z',
  groupSortDesc: 'Z → A',
  groupSortByKey: 'Nom',
  groupSortByCount: 'Volume',
  groupSortCountAsc: 'Moins de lignes d\'abord',
  groupSortCountDesc: 'Plus de lignes d\'abord',
  groupRowsPerGroup: 'Lignes par groupe :',
  groupShowAll: 'Toutes',
  groupEmpty: '(vide)',
  groupTooMany: (count) => `⚠ Trop de groupes (${count}) — affinez les données ou choisissez une autre colonne`,
  lazyRetry: 'Réessayer',
  lazyErrorTitle: 'Erreur de chargement — cliquer pour réessayer',
  lazyErrorMenuTitle: 'Erreur de chargement',
  cellEmpty: 'N/A',
  emptyState: 'Aucune donnée',
  loadingState: 'Chargement des données...',
  filterPanelTitle: (count) => count > 1 ? 'Filtres' : 'Filtre',
  filterBlockDefaultTitle: 'Filtrer',
  filterEmptyState: 'Aucune donnée',
  exportButtonLabel: 'Exporter',
  preferencesMenuLabel: 'Préférences',
  preferencesEdit: 'Éditer',
  preferencesSave: 'Sauvegarder',
  preferencesClear: 'Réinitialiser',
  preferencesSavedMessage: 'Configuration enregistrée. Vous pouvez la réinitialiser à tout moment via Préférences → Réinitialiser.',
  preferencesClearedMessage: 'Configuration réinitialisée.',
  preferencesConfirmEdit: 'Valider les modifications',
  preferencesEditTitle: 'Mode édition',
  preferencesEditHint: 'Glissez les colonnes pour les réordonner, tirez leur bord droit pour les redimensionner.',
  preferencesEditDone: 'Terminer',
  preferencesEditCancel: 'Annuler',
};

/**
 * Token d'injection pour surcharger tout ou partie des labels de jquery-table.
 * Accepte un `Partial<JqtI18n>` — seules les clés fournies écrasent les défauts.
 */
export const JQT_I18N = new InjectionToken<Partial<JqtI18n>>('JQT_I18N');
