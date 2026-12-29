const STORAGE_PREFIX = 'jqtl_prefs_';

/** Vue mémorisée : filtres, champs, regroupement et empilement. */
export interface SavedTimelineView {
  /** Valeurs sélectionnées, par clé de filtre. */
  filters: Record<string, string[]>;
  /** Filtres retirés du panneau (menu « Filtrer par »). */
  hiddenFilters: string[];
  /** Champs affichés ; `null` : réglage par défaut de la config. */
  fields: string[] | null;
  groupBy: string | null;
  /** Option « Empiler » ; absente : réglage par défaut de la config. */
  stacked?: boolean;
}

const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(v => typeof v === 'string');

/** Persistance de la vue dans le localStorage (clé fournie par `preferences.id`). */
export class TimelinePreferencesManager {
  readonly key: string;

  constructor(id: string) {
    this.key = STORAGE_PREFIX + id;
  }

  /**
   * Vue sauvegardée, ou `null` si absente, corrompue ou invalide. L'ancien format (`hiddenTypes` + `groupBy`)
   * est accepté : seul le regroupement est conservé.
   */
  load(): SavedTimelineView | null {
    try {
      const raw = localStorage.getItem(this.key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed === null || typeof parsed !== 'object') return null;
      const legacy = Array.isArray(parsed.hiddenTypes);
      const current = Array.isArray(parsed.hiddenFilters) && parsed.filters !== null && typeof parsed.filters === 'object';
      if (!legacy && !current) return null;
      const filters: Record<string, string[]> = {};
      if (current) {
        for (const [key, values] of Object.entries(parsed.filters)) {
          if (isStringArray(values) && values.length) filters[key] = values;
        }
      }
      return {
        filters,
        hiddenFilters: current ? parsed.hiddenFilters.filter((k: unknown): k is string => typeof k === 'string') : [],
        fields: current && isStringArray(parsed.fields) ? parsed.fields : null,
        groupBy: typeof parsed.groupBy === 'string' ? parsed.groupBy : null,
        ...(typeof parsed.stacked === 'boolean' ? { stacked: parsed.stacked } : {}),
      };
    } catch {
      return null;
    }
  }

  save(view: SavedTimelineView): void {
    try {
      localStorage.setItem(this.key, JSON.stringify(view));
    } catch {
      // stockage indisponible (mode privé, quota) : la sauvegarde est ignorée
    }
  }

  clear(): void {
    try {
      localStorage.removeItem(this.key);
    } catch {
      // stockage indisponible : rien à effacer
    }
  }

  hasSaved(): boolean {
    return this.load() !== null;
  }
}
