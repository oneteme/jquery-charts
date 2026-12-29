import {
  TimelineFieldDef, TimelineFilterDef, TimelineGroupByDef, TimelineProvider,
} from '../model/jquery-timeline.model';
import { resolveFilterDefs, sameSelection, sanitizeSelection, TimelineFilterSelection } from './timeline-filters';
import { SavedTimelineView } from './timeline-preferences';

/**
 * Réglages de la vue choisis par l'utilisateur (filtres, champ, regroupement, « Empiler »), initialisés depuis la config.
 * Chaque valeur initiale est appliquée au premier affichage, puis seulement quand la config la change.
 */
export class TimelineViewState<T> {
  filterDefs: TimelineFilterDef<T>[] = [];
  /** Filtres retirés du panneau. */
  hiddenFilters = new Set<string>();
  filterSelection: TimelineFilterSelection = {};
  /** `true` quand la sélection a été imposée (config, préférences) et doit être transmise au panneau. */
  presetPending = false;
  fieldDefs: TimelineFieldDef<T>[] = [];
  /** Champ affiché dans la barre et le tooltip : toujours un seul, `null` si la config n'en définit aucun. */
  selectedField: string | null = null;
  groupByKey: string | null = null;
  stacked = true;

  private filterSignature: string | undefined;
  private lastInitialFilters: string | undefined;
  private fieldSignature: string | undefined;
  private lastDefaultGroupBy: string | undefined;
  private lastDefaultStacked: boolean | undefined;

  /** `force` : revient aux valeurs initiales de la config, même si elles n'ont pas changé. */
  applyConfig(config: TimelineProvider<T> | null | undefined, filterTypeLabel: string, force = false): void {
    this.applyFilters(config, filterTypeLabel, force);
    this.applyFields(config, force);
    this.applyGroupBy(config, force);
    this.applyStacked(config, force);
  }

  /** Vue mémorisée par les préférences ; les clés inconnues de la config sont ignorées. */
  restore(config: TimelineProvider<T>, saved: SavedTimelineView): void {
    const knownFilters = new Set(this.filterDefs.map(f => f.key));
    this.hiddenFilters = new Set(saved.hiddenFilters.filter(key => knownFilters.has(key)));
    this.filterSelection = sanitizeSelection(saved.filters, this.filterDefs, this.hiddenFilters);
    this.presetPending = true;
    if (saved.fields) {
      const knownFields = new Set(this.fieldDefs.map(f => f.key));
      this.selectedField = saved.fields.find(key => knownFields.has(key)) ?? this.selectedField;
    }
    this.groupByKey = this.knownGroupBy(config, saved.groupBy);
    if (config.organizer?.showStack && saved.stacked !== undefined) this.stacked = saved.stacked;
  }

  snapshot(config: TimelineProvider<T>): SavedTimelineView {
    return {
      filters: this.cloneSelection(),
      hiddenFilters: [...this.hiddenFilters],
      fields: this.selectedField ? [this.selectedField] : [],
      groupBy: this.groupByKey,
      stacked: config.organizer?.showStack ? this.stacked : undefined,
    };
  }

  /** `key` si la config propose ce regroupement, sinon `null`. */
  knownGroupBy(config: TimelineProvider<T> | null | undefined, key: string | null | undefined): string | null {
    return config?.organizer?.groupBy?.some(def => def.key === key) ? key! : null;
  }

  activeGroupBy(config: TimelineProvider<T>): TimelineGroupByDef<T> | undefined {
    return this.groupByKey === null ? undefined : config.organizer?.groupBy?.find(def => def.key === this.groupByKey);
  }

  /** Définition du champ affiché (liste d'au plus un élément). */
  get activeFields(): TimelineFieldDef<T>[] {
    return this.fieldDefs.filter(f => f.key === this.selectedField);
  }

  get shownFilterKeys(): string[] {
    return this.filterDefs.filter(f => !this.hiddenFilters.has(f.key)).map(f => f.key);
  }

  /** N'affiche que les filtres `shown`. La sélection d'un filtre retiré est abandonnée ; retourne `true` si elle change. */
  showOnlyFilters(shown: ReadonlySet<string>): boolean {
    this.hiddenFilters = new Set(this.filterDefs.filter(f => !shown.has(f.key)).map(f => f.key));
    return this.setSelection(sanitizeSelection(this.filterSelection, this.filterDefs, this.hiddenFilters));
  }

  /** Retourne `true` si la sélection change. */
  setSelection(selection: TimelineFilterSelection): boolean {
    if (sameSelection(selection, this.filterSelection)) {
      return false;
    }
    this.filterSelection = selection;
    return true;
  }

  cloneSelection(): TimelineFilterSelection {
    return Object.fromEntries(Object.entries(this.filterSelection).map(([key, values]) => [key, [...values]]));
  }

  /**
   * Sélection unique : le champ nouvellement coché remplace le précédent.
   * Décocher le champ actif n'a pas d'effet, puisqu'un champ reste toujours sélectionné.
   */
  selectField(requested: readonly string[]): boolean {
    const next = requested.find(key => key !== this.selectedField && this.fieldDefs.some(f => f.key === key));
    if (next === undefined) return false;
    this.selectedField = next;
    return true;
  }

  /** Un filtre n'est affiché au chargement que s'il a une sélection initiale et n'est pas `hidden`. */
  private applyFilters(config: TimelineProvider<T> | null | undefined, typeLabel: string, force: boolean): void {
    const defs = resolveFilterDefs(config, typeLabel);
    this.filterDefs = defs;
    const filterSignature = defs.map(d => `${d.key}:${d.hidden ? 1 : 0}`).join('\u0000');
    const initial = config?.organizer?.initialFilters;
    const initialSignature = JSON.stringify(initial ?? null);
    const defsChanged = force || filterSignature !== this.filterSignature;
    const initialChanged = force || initialSignature !== this.lastInitialFilters;
    if (!defsChanged && !initialChanged) return;
    this.filterSignature = filterSignature;
    this.lastInitialFilters = initialSignature;
    const configHidden = new Set(defs.filter(d => d.hidden).map(d => d.key));
    this.filterSelection = sanitizeSelection(initialChanged ? initial : this.filterSelection, defs, configHidden);
    this.hiddenFilters = new Set(defs.filter(d => !this.filterSelection[d.key]).map(d => d.key));
    this.presetPending = true;
  }

  private applyFields(config: TimelineProvider<T> | null | undefined, force: boolean): void {
    const defs = config?.organizer?.fields ?? [];
    this.fieldDefs = defs;
    const signature = defs.map(f => `${f.key}:${f.visible === false ? 0 : 1}`).join('\u0000');
    if (!force && signature === this.fieldSignature) return;
    this.fieldSignature = signature;
    this.selectedField = (defs.find(f => f.visible !== false) ?? defs[0])?.key ?? null;
  }

  private applyGroupBy(config: TimelineProvider<T> | null | undefined, force: boolean): void {
    const initial = config?.organizer?.defaultGroupBy;
    if (!force && initial === this.lastDefaultGroupBy) return;
    this.lastDefaultGroupBy = initial;
    this.groupByKey = this.knownGroupBy(config, initial);
  }

  private applyStacked(config: TimelineProvider<T> | null | undefined, force: boolean): void {
    const initial = config?.organizer?.defaultStacked;
    if (!force && initial === this.lastDefaultStacked) return;
    this.lastDefaultStacked = initial;
    this.stacked = initial !== false;
  }
}
