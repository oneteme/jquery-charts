import { SavedTableConfig, TableColumnProvider, TablePreferencesConfig, TableProvider } from './jquery-table.model';
import { TablePreferencesManager } from './component/table-preferences.manager';
import { hashColumnKeys } from './component/table.utils';

const strings = (value: unknown): string[] | undefined =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : undefined;

/** Les mêmes préférences que celles que le tableau chargera : `tableId` par défaut déduit des colonnes, activées sauf demande contraire. */
function loadSavedConfig(config: TableProvider, columns: TableColumnProvider[]): SavedTableConfig | null {
  const prefs: TablePreferencesConfig = {
    enabled: true,
    tableId: hashColumnKeys(columns.map(c => c.key)),
    ...config.preferences,
  };
  if (!prefs.enabled || !prefs.tableId) return null;
  const saved = new TablePreferencesManager(prefs.tableId).load();
  return saved && typeof saved === 'object' ? saved : null;
}

/**
 * Colonnes `lazy` que le tableau demandera dès son premier rendu avec cette config et les préférences enregistrées
 * (colonnes affichées, Group by, Slice by dynamique et filtres, slices statiques visibles).
 *
 * À appeler **avant** la première requête de l'application : elle y inclut ces colonnes et les déclare dans
 * `config.initialLazyColumns`, ce qui évite une seconde requête au rechargement de la page.
 * Ne couvre que `config.columns`. Retourne `[]` si aucune colonne lazy n'est utilisée.
 */
export function getInitialLazyColumns<T = any>(config: TableProvider<T> | null | undefined): string[] {
  const columns = (config?.columns ?? []) as TableColumnProvider[];
  if (!config || !columns.some(column => column.lazy)) return [];

  const byKey = new Map(columns.map(column => [column.key, column]));
  const saved = loadSavedConfig(config, columns);
  const used = new Set<string>();
  const add = (key: string | null | undefined) => { if (key && byKey.get(key)?.lazy) used.add(key); };

  // Une colonne lazy est forcément optionnelle : sans préférences, aucune n'est affichée.
  (strings(saved?.columnOrder) ?? strings(saved?.visibleColumns) ?? []).forEach(add);

  const staticSliceKeys = new Set((config.slices ?? []).map(slice => slice.columnKey).filter((key): key is string => !!key));
  const filterEntries = Object.entries(saved?.sliceFilters && typeof saved.sliceFilters === 'object' ? saved.sliceFilters : {});
  const filteredKeys = filterEntries
    .filter(([key, values]) => key.startsWith('column:') && Array.isArray(values) && values.length > 0)
    .map(([key]) => key.slice('column:'.length));
  const isSliceable = (column?: TableColumnProvider) =>
    !!column && column.sliceable !== false && (!!column.header || column.sliceable === true);
  [...(strings(saved?.dynamicSliceKeys) ?? []), ...filteredKeys]
    .filter(key => !staticSliceKeys.has(key) && isSliceable(byKey.get(key)))
    .forEach(add);

  const hidden = saved
    ? new Set(strings(saved.hiddenSliceKeys) ?? [])
    : new Set((config.slices ?? []).filter(slice => slice.hidden && slice.columnKey).map(slice => slice.columnKey!));
  filteredKeys.forEach(key => hidden.delete(key));
  (config.slices ?? []).forEach(slice => { if (slice.columnKey && !hidden.has(slice.columnKey)) add(slice.columnKey); });

  add(saved && saved.groupBy !== undefined ? saved.groupBy : config.defaultGroupBy);
  return [...used];
}
