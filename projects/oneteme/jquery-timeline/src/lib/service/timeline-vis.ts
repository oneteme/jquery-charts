/* Réglages et contournements propres à vis-timeline. */
import { mergeDeep } from '@oneteme/jquery-core';
import type { DataSet } from 'vis-data';
import { DataItem, Timeline, TimelineOptions } from 'vis-timeline';
import { TimelineProvider } from '../model/jquery-timeline.model';

// `overflowMethod: 'cap'` : la timeline clippe son contenu (angles arrondis), le tooltip reste donc à l'intérieur
const DEFAULT_OPTIONS: TimelineOptions = {
  tooltip: { followMouse: true, overflowMethod: 'cap' },
  // Avec l'orientation « bottom » (défaut vis), chaque croissance du contenu décale le scroll vers le bas.
  orientation: { item: 'top' },
};

/** Options de la config fusionnées sur les défauts de la lib ; le plein écran prime sur `config.height`. */
export function buildTimelineOptions<T>(config: TimelineProvider<T> | null | undefined, fullscreen: boolean): TimelineOptions {
  const options = mergeDeep({}, DEFAULT_OPTIONS, config?.options ?? {}) as TimelineOptions;
  if (fullscreen) options.height = '100%';
  else if (config?.height) options.height = config.height;
  return options;
}

/** Chemins (`cluster.maxItems`) de toutes les options, pour détecter celles qu'une nouvelle config retire. */
export function collectOptionPaths(value: unknown, prefix = '', paths = new Set<string>()): Set<string> {
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    paths.add(path);
    if (child !== null && typeof child === 'object' && Object.getPrototypeOf(child) === Object.prototype) {
      collectOptionPaths(child, path, paths);
    }
  }
  return paths;
}

export interface FirstDrawHandler {
  /** `false` si l'instance a été détruite ou remplacée entre-temps. */
  isCurrent(timeline: Timeline): boolean;
  onFirstDraw(): void;
}

/** Instance vis-timeline qui signale son premier dessin, puis appelle `onInitialDrawComplete` s'il est fourni. */
export function createTimeline(
  host: HTMLElement,
  items: DataSet<DataItem>,
  options: TimelineOptions,
  { isCurrent, onFirstDraw }: FirstDrawHandler,
): Timeline {
  // vis ne révèle la timeline qu'au dessin qui suit `rangechanged` (émis 200 ms après le cadrage) : sans ce
  // redessin, il faut attendre le prochain rafraîchissement de la barre « maintenant », jusqu'à 1 s.
  const reveal = (): void => timeline.redraw();
  const { onInitialDrawComplete } = options;
  const timeline: Timeline = new Timeline(host, items, {
    ...options,
    onInitialDrawComplete: () => {
      if (!isCurrent(timeline)) return;
      timeline.off('rangechanged', reveal);
      onFirstDraw();
      onInitialDrawComplete?.();
    },
  });
  timeline.on('rangechanged', reveal);
  return timeline;
}
