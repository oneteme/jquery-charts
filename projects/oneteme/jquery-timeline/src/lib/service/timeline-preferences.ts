const STORAGE_PREFIX = 'jqtl_prefs_';

/** Vue mémorisée : types masqués et regroupement actif. */
export interface SavedTimelineView {
  hiddenTypes: string[];
  groupBy: string | null;
}

/** Persistance de la vue dans le localStorage (clé fournie par `preferences.id`). */
export class TimelinePreferencesManager {
  readonly key: string;

  constructor(id: string) {
    this.key = STORAGE_PREFIX + id;
  }

  /** Vue sauvegardée, ou `null` si absente, corrompue ou invalide. */
  load(): SavedTimelineView | null {
    try {
      const raw = localStorage.getItem(this.key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed?.hiddenTypes)) return null;
      return {
        hiddenTypes: parsed.hiddenTypes.filter((t: unknown): t is string => typeof t === 'string'),
        groupBy: typeof parsed.groupBy === 'string' ? parsed.groupBy : null,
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
