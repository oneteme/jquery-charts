import type { Timeline } from 'vis-timeline';

/** Durée des animations de défilement vertical (retour en haut ou en bas). */
const SCROLL_DURATION_MS = 400;

/**
 * Défilement vertical interne de vis-timeline, absent des typings. L'offset est négatif ou nul : 0 = tout en haut.
 */
interface VisVerticalScroll {
  readonly props: { scrollTopMin: number };
  _getScrollTop(): number;
  _setScrollTop(scrollTop: number): number;
  _redraw(): void;
}

/**
 * Défilement vertical d'une timeline : visibilité des boutons « retour en haut » / « aller en bas » et animations.
 */
export class TimelineVerticalScroll {
  private frame?: number;
  /** Vrai dès que l'utilisateur a déplacé la timeline verticalement. */
  private moved = false;
  private top = false;
  private bottom = false;

  constructor(
    private readonly timeline: () => Timeline | undefined,
    private readonly onVisibilityChange: (showTop: boolean, showBottom: boolean) => void,
  ) {}

  /** Arrête toute animation et oublie les déplacements de l'instance précédente (boutons masqués). */
  reset(): void {
    this.stop();
    this.moved = false;
    this.top = false;
    this.bottom = false;
  }

  /** `scroll` (molette) et `verticalDrag` (glisser) ne sont émis que par l'utilisateur : ils activent les boutons ; `changed` suit chaque redessin. */
  bind(timeline: Timeline): void {
    timeline.on('scroll', () => this.onUserMove());
    timeline.on('verticalDrag', () => this.onUserMove());
    timeline.on('changed', () => this.updateVisibility());
  }

  /** Ramène la timeline tout en haut par une animation (ease-out). */
  toTop(): void {
    this.animate(() => 0);
  }

  /** Amène la timeline tout en bas par une animation (ease-out). */
  toBottom(): void {
    this.animate(vis => vis.props.scrollTopMin);
  }

  stop(): void {
    if (this.frame === undefined) return;
    cancelAnimationFrame(this.frame);
    this.frame = undefined;
  }

  private get vis(): VisVerticalScroll | undefined {
    return this.timeline() as unknown as VisVerticalScroll | undefined;
  }

  private onUserMove(): void {
    this.stop();
    this.moved = true;
    this.updateVisibility();
  }

  /**
   * Les boutons apparaissent une fois que l'utilisateur a déplacé la timeline verticalement : « retour en haut »
   * tant qu'elle n'est pas tout en haut, « aller en bas » tant qu'elle n'est pas tout en bas. Le décalage automatique de vis
   * lors de la croissance du contenu ne les active donc pas.
   */
  private updateVisibility(): void {
    const vis = this.vis;
    const offset = vis?._getScrollTop() ?? 0;
    const top = this.moved && offset < 0;
    const bottom = this.moved && offset > (vis?.props.scrollTopMin ?? 0);
    if (top === this.top && bottom === this.bottom) return;
    this.top = top;
    this.bottom = bottom;
    this.onVisibilityChange(top, bottom);
  }

  /**
   * La cible est relue à chaque frame : vis finalise la hauteur du contenu pendant les redessins, donc le bas de la
   * timeline peut encore évoluer pendant l'animation.
   */
  private animate(target: (vis: VisVerticalScroll) => number): void {
    const vis = this.vis;
    if (!vis) return;
    this.stop();
    const from = vis._getScrollTop();
    const startedAt = performance.now();
    const step = (now: number): void => {
      const progress = Math.min(Math.max((now - startedAt) / SCROLL_DURATION_MS, 0), 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const to = target(vis);
      vis._setScrollTop(from + (to - from) * eased);
      vis._redraw();
      this.frame = progress < 1 ? requestAnimationFrame(step) : undefined;
    };
    this.frame = requestAnimationFrame(step);
  }
}
