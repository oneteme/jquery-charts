import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, HostBinding,
  HostListener, inject, Input, isDevMode, NgZone, OnChanges, OnDestroy, Output, SimpleChanges, ViewChild, ViewEncapsulation,
} from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { OverlayContainer } from '@angular/cdk/overlay';
import { MatIconModule } from '@angular/material/icon';
import { FullscreenManager, mergeDeep } from '@oneteme/jquery-core';
import { OrganizerButtonEvent, OrganizerConfig, OrganizerState, SlicePanelComponent } from '@oneteme/jquery-organizer';
import { DataSet } from 'vis-data';
import { DataGroup, DataItem, Timeline, TimelineOptions } from 'vis-timeline';
import {
  TimelineFieldDef, TimelineFilterDef, TimelineGroupByDef, TimelineGroupDef, TimelineId, TimelineItemEvent, TimelineProvider,
  TimelineRangeEvent,
} from '../../model/jquery-timeline.model';
import { mapTimelineItems } from '../../service/timeline-mapper';
import { applyGroupBy, buildGroupsFromItems, buildTimelineGroups, unstackItems, withGroupTitles } from '../../service/timeline-groups';
import {
  DEFAULT_WINDOWING_PADDING, filterItemsByRange, isWindowingActive,
} from '../../service/timeline-windowing';
import { filterGroupsByItems, filterItemsByQuery, normalizeSearchQuery } from '../../service/timeline-search';
import {
  buildFilterPredicate, buildFilterSlices, filterItemsByRows, presetToSelection, resolveFilterDefs, sameSelection,
  sanitizeSelection, selectionToPreset, TimelineFilterSelection, TimelineFilterSlices,
} from '../../service/timeline-filters';
import { TimelineOrganizerButtonComponent } from '../organizer-button/organizer-button.component';
import { JQTL_I18N, JqtlI18n, resolveTimelineI18n } from '../../jqtl-i18n.token';
import { buildTimelineCsv, downloadCsv } from '../../service/timeline-export';
import { TimelinePreferencesManager } from '../../service/timeline-preferences';

// `overflowMethod: 'cap'` : la timeline clippe son contenu (angles arrondis), le tooltip reste donc à l'intérieur
const DEFAULT_OPTIONS: TimelineOptions = {
  tooltip: { followMouse: true, overflowMethod: 'cap' },
  // Avec l'orientation « bottom » (défaut vis), chaque croissance du contenu décale le scroll vers le bas.
  orientation: { item: 'top' },
};
const DEFAULT_SEARCH_DEBOUNCE_MS = 200;
const STATUS_MESSAGE_MS = 4000;
/** Délai minimal entre deux rechargements du windowing pendant un déplacement de la plage. */
const WINDOWING_REFRESH_MS = 150;
/** Durée des animations de défilement vertical (retour en haut ou en bas). */
const SCROLL_DURATION_MS = 400;
/** Au-delà, le calcul est différé d'une image : le squelette est affiché avant que le navigateur ne soit bloqué. */
const HEAVY_ROWS = 300;
/** Lignes du squelette de chargement : position et largeur de chaque barre, en %. Répétées pour remplir les grandes hauteurs. */
const SKELETON_BARS = [
  { left: 2, width: 38 }, { left: 14, width: 22 }, { left: 30, width: 46 }, { left: 10, width: 16 },
  { left: 52, width: 28 }, { left: 38, width: 40 }, { left: 66, width: 18 }, { left: 24, width: 34 },
];

/**
 * Défilement vertical interne de vis-timeline, absent des typings. L'offset est négatif ou nul : 0 = tout en haut.
 */
interface VisVerticalScroll {
  readonly props: { scrollTopMin: number };
  _getScrollTop(): number;
  _setScrollTop(scrollTop: number): number;
  _redraw(): void;
}

/** Chemins (`cluster.maxItems`) de toutes les options, pour détecter celles qu'une nouvelle config retire. */
function collectOptionPaths(value: unknown, prefix = '', paths = new Set<string>()): Set<string> {
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    paths.add(path);
    if (child !== null && typeof child === 'object' && Object.getPrototypeOf(child) === Object.prototype) {
      collectOptionPaths(child, path, paths);
    }
  }
  return paths;
}

/** Égalité superficielle de deux entrées de DataSet (dates comparées par valeur). */
function sameEntry(a: object, b: object): boolean {
  if (a === b) return true;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => {
    const x = left[key];
    const y = right[key];
    if (x === y) return true;
    if (x instanceof Date && y instanceof Date) return x.getTime() === y.getTime();
    return Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((v, i) => v === y[i]);
  });
}

@Component({
  selector: 'jquery-timeline',
  standalone: true,
  imports: [NgFor, NgIf, MatIconModule, TimelineOrganizerButtonComponent, SlicePanelComponent],
  templateUrl: './timeline.component.html',
  styleUrls: ['./timeline.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
})
export class TimelineComponent<T = any> implements AfterViewInit, OnChanges, OnDestroy {
  @Input({ required: true }) config!: TimelineProvider<T>;
  @Input() data: T[] | null | undefined = [];
  /** Données en cours de chargement : affiche le squelette ; `config` peut alors être absente. */
  @Input() loading = false;

  @Output() itemClick = new EventEmitter<TimelineItemEvent<T>>();
  @Output() itemDoubleClick = new EventEmitter<TimelineItemEvent<T>>();
  @Output() rangeChange = new EventEmitter<TimelineRangeEvent>();
  /** Requête de recherche appliquée (après debounce). */
  @Output() searchChange = new EventEmitter<string>();
  /** Valeurs sélectionnées dans le panneau « Filtrer par », par clé de filtre. */
  @Output() filtersChange = new EventEmitter<TimelineFilterSelection>();
  /** Regroupement actif de l'Organizer (clé, ou `null` s'il est désactivé). */
  @Output() groupByChange = new EventEmitter<string | null>();
  /** État de l'option « Empiler » de « Grouper par ». */
  @Output() stackedChange = new EventEmitter<boolean>();
  /** Émis une fois l'instance vis-timeline créée : permet d'accéder à l'API native. */
  @Output() timelineReady = new EventEmitter<Timeline>();

  @HostBinding('class.visual-fullscreen') isFullscreen = false;
  @ViewChild('host', { static: true }) private host!: ElementRef<HTMLElement>;
  @ViewChild(SlicePanelComponent) private slicePanelRef?: SlicePanelComponent<T>;

  /** Saisie en cours dans la barre de recherche. */
  searchQuery = '';
  /** Nombre d'items correspondant à la recherche. */
  matchedCount = 0;
  /** Panneau « Filtrer par » : slices, colonnes, données et sélection à appliquer (recalculés à chaque changement de config, de données ou de filtres affichés). */
  filterSlices: TimelineFilterSlices<T> = { keys: [], columns: [], configs: [] };
  filterPanelData: T[] = [];
  presetKeys: string[][] | null = null;
  filtersCollapsed = false;
  /** Configuration et état du bouton Organizer (recalculés à chaque changement, pas à chaque détection). */
  organizerConfig: OrganizerConfig = {};
  organizerState: OrganizerState = {};
  /** Message transitoire (enregistrement / réinitialisation des préférences). */
  statusMessage: string | null = null;
  /** Boutons « retour en haut » / « aller en bas » : affichés après un déplacement vertical de l'utilisateur, selon la position. */
  showScrollTop = false;
  showScrollBottom = false;
  /** Calcul différé en attente. */
  busy = false;
  readonly skeletonBars = [...SKELETON_BARS, ...SKELETON_BARS];

  private timeline?: Timeline;
  private viewReady = false;
  /** `false` tant que vis-timeline n'a pas terminé son premier dessin (la timeline est alors invisible). */
  private drawn = false;
  private pendingFrame?: number;
  private pendingTask?: ReturnType<typeof setTimeout>;
  private scrollFrame?: number;
  /** Vrai dès que l'utilisateur a déplacé la timeline verticalement (réinitialisé au montage). */
  private verticalMoved = false;
  private readonly items = new DataSet<DataItem>();
  private readonly groups = new DataSet<DataGroup>();
  private rows = new Map<TimelineId, T>();
  private types = new Map<TimelineId, string>();
  private filterDefs: TimelineFilterDef<T>[] = [];
  private filterSignature: string | undefined;
  private hiddenFilters = new Set<string>();
  private filterSelection: TimelineFilterSelection = {};
  private filterPredicate: ((row: T) => boolean) | null = null;
  /** `true` quand la sélection a été imposée (config, préférences) et doit être transmise au panneau. */
  private presetPending = false;
  private lastInitialFilters: string | undefined;
  private fieldDefs: TimelineFieldDef<T>[] = [];
  private fieldSignature: string | undefined;
  /** Champ affiché dans la barre et le tooltip : toujours un seul, `null` si la config n'en définit aucun. */
  private selectedField: string | null = null;
  private groupByKey: string | null = null;
  private lastDefaultGroupBy: string | undefined;
  private stacked = true;
  private lastDefaultStacked: boolean | undefined;
  /** Lanes du regroupement non empilé ; `null` quand les lanes sont déduites des valeurs de groupe. */
  private unstackedGroups: TimelineGroupDef[] | null = null;
  private preferences: TimelinePreferencesManager | null = null;
  private preferencesId?: string;
  private hasSavedPreferences = false;
  private statusTimer?: ReturnType<typeof setTimeout>;
  private allItems: DataItem[] = [];
  /** Items après filtres et recherche : base du windowing. */
  private searchedItems: DataItem[] = [];
  private appliedQuery = '';
  private lastInitialQuery: string | undefined;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private hasGroups = false;
  private groupsBound = false;
  private fitted = false;
  private customTimeIds: TimelineId[] = [];
  private resizeObserver?: ResizeObserver;
  private resizeFrame?: number;
  private rangeTimer?: ReturnType<typeof setTimeout>;
  private progressTimer?: ReturnType<typeof setInterval>;
  private progressMs?: number;
  private hasInProgress = false;
  private optionPaths = new Set<string>();
  private duplicateSignature = '';
  /** Dernières entrées confiées à chaque DataSet : seules celles qui changent sont renvoyées à vis-data. */
  private readonly pushed = new WeakMap<DataSet<any, any>, Map<TimelineId, object>>();

  /** Textes de l'interface : défauts français surchargés par `JQTL_I18N`. */
  readonly i18n: JqtlI18n = resolveTimelineI18n(inject(JQTL_I18N, { optional: true }));
  private readonly overlayContainer = inject(OverlayContainer);

  constructor(
    private readonly zone: NgZone,
    private readonly cdr: ChangeDetectorRef,
    private readonly el: ElementRef<HTMLElement>,
  ) {}

  get showSearchBar(): boolean { return this.config?.search?.enabled === true; }
  get showFilters(): boolean { return this.filterSlices.configs.length > 0; }
  get showFilterCounts(): boolean { return this.config?.organizer?.filterPanel?.showCounts !== false; }
  get showExport(): boolean { return this.config?.export?.enabled === true; }
  get showPreferences(): boolean { return this.config?.preferences?.enabled === true && !!this.config.preferences.id; }
  get showOrganizer(): boolean { return this.config?.organizer?.enabled === true || this.showExport || this.showPreferences; }
  get showToolbar(): boolean { return this.showSearchBar || this.showOrganizer || this.showFilterExpandBtn; }
  /** Panneau demandé : au moins un filtre coché dans l'Organizer (sélection initiale, préférences ou choix manuel). */
  get filtersOpen(): boolean { return this.filterDefs.some(def => !this.hiddenFilters.has(def.key)); }
  get filtersVisible(): boolean { return this.showFilters && this.filtersOpen && !this.filtersCollapsed; }
  get showFilterExpandBtn(): boolean { return this.showFilters && this.filtersOpen && this.filtersCollapsed; }
  get organizerHideMenuValues(): boolean { return this.config?.organizer?.hideMenuValues === true; }

  get searchPlaceholder(): string { return this.config?.search?.placeholder ?? this.i18n.searchPlaceholder; }

  /** Attente des données, calcul différé, ou premier dessin d'items par vis-timeline. */
  get showSkeleton(): boolean {
    if (this.loading || this.data == null || this.busy) return true;
    return !this.drawn && this.searchedItems.length > 0;
  }

  get loadingLabel(): string { return this.config?.labels?.loading ?? this.i18n.loadingState; }

  private get isHeavy(): boolean { return (this.data?.length ?? 0) > HEAVY_ROWS; }

  /** Message d'état vide ; `null` tant que les données ne sont pas fournies ou si au moins un item est affiché. */
  get emptyMessage(): string | null {
    if (this.data == null || !this.config) return null;
    if (this.allItems.length === 0) return this.config?.labels?.empty ?? this.i18n.emptyState;
    if (this.searchedItems.length === 0) return this.config?.labels?.noResults ?? this.i18n.noResults;
    return null;
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    if (this.config) this.initialize();
    this.cdr.detectChanges();
  }

  ngOnChanges(changes: SimpleChanges): void {
    // sans config (chargement en cours), la timeline reste en l'état sous le squelette
    if (!this.viewReady || !this.config) return;
    if (!this.timeline) {
      if (changes['config'] || changes['data']) this.initialize();
      return;
    }
    this.zone.runOutsideAngular(() => {
      if (changes['config']) {
        this.applyInitialQuery();
        this.applyInitialFilters();
        this.applyInitialFields();
        this.applyInitialGroupBy();
        this.applyInitialStacked();
        this.syncPreferences();
        this.applyOptions();
        this.syncCustomTimes();
        this.syncProgressTimer();
      }
      if (changes['config'] || changes['data']) this.rebuildFilterPanel();
      if (changes['data'] && this.config?.fitOnDataChange) this.fitted = false;
      if (changes['config'] || changes['data']) {
        this.syncAll();
        this.fitIfNeeded();
      }
    });
  }

  /** Applique la config puis crée la timeline, après une image pour les gros volumes. */
  private initialize(): void {
    this.applyInitialQuery();
    this.applyInitialFilters();
    this.applyInitialFields();
    this.applyInitialGroupBy();
    this.applyInitialStacked();
    this.syncPreferences();
    this.filtersCollapsed = this.config.organizer?.filterPanel?.collapsed === true;
    this.rebuildFilterPanel();
    this.refreshOrganizer();
    if (this.isHeavy) {
      this.afterPaint(() => this.mount());
    } else {
      this.cancelPendingTask();
      this.mount();
    }
  }

  private mount(): void {
    try {
      this.syncData();
      this.syncGroups();
      this.refreshOrganizer();
      this.zone.runOutsideAngular(() => {
        this.mountTimeline(this.buildOptions());
        this.syncProgressTimer();
        this.observeResize();
      });
      this.fitIfNeeded();
    } catch (error) {
      this.drawn = true;
      throw error;
    }
    this.cdr.detectChanges();
    this.zone.run(() => this.timelineReady.emit(this.timeline));
  }

  /** Exécute `task` une fois l'écran repeint avec le squelette ; une tâche en attente est remplacée. */
  private afterPaint(task: () => void): void {
    this.cancelPendingTask();
    this.busy = true;
    this.cdr.markForCheck();
    this.zone.runOutsideAngular(() => {
      this.pendingFrame = requestAnimationFrame(() => {
        this.pendingTask = setTimeout(() => {
          this.busy = false;
          try {
            task();
          } finally {
            this.cdr.detectChanges();
          }
        });
      });
    });
  }

  private cancelPendingTask(): void {
    if (this.pendingFrame !== undefined) cancelAnimationFrame(this.pendingFrame);
    clearTimeout(this.pendingTask);
    this.pendingFrame = undefined;
    this.pendingTask = undefined;
    this.busy = false;
  }

  ngOnDestroy(): void {
    this.cancelPendingTask();
    clearTimeout(this.searchTimer);
    clearTimeout(this.statusTimer);
    clearTimeout(this.rangeTimer);
    clearInterval(this.progressTimer);
    if (this.resizeFrame !== undefined) cancelAnimationFrame(this.resizeFrame);
    this.resizeObserver?.disconnect();
    this.stopScrollAnimation();
    this.timeline?.destroy();
    this.timeline = undefined;
    if (this.isFullscreen) this.attachOverlays(false);
  }

  /**
   * En plein écran, seul l'élément plein écran est affiché : les menus CDK (organizer) doivent donc
   * être rattachés à l'intérieur, sinon ils sont invisibles et non cliquables.
   */
  private attachOverlays(fullscreen: boolean): void {
    const container = this.overlayContainer.getContainerElement();
    const target = fullscreen ? this.el.nativeElement : document.body;
    if (container.parentElement !== target) target.appendChild(container);
  }

  /** Recalcule la timeline depuis `data` et `config` : à appeler après une mutation en place, que OnPush ne détecte pas. */
  refresh(): void {
    if (!this.config) return;
    this.rebuildFilterPanel();
    this.refreshAndRender();
  }

  /** Cadre la vue sur tous les items affichés. */
  fit(): void {
    this.zone.runOutsideAngular(() => this.fitAll());
  }

  onSearchInput(value: string): void {
    this.searchQuery = value;
    clearTimeout(this.searchTimer);
    const delay = this.config?.search?.debounceMs ?? DEFAULT_SEARCH_DEBOUNCE_MS;
    if (delay <= 0) this.applySearch();
    else this.searchTimer = setTimeout(() => this.applySearch(), delay);
  }

  clearSearch(): void {
    clearTimeout(this.searchTimer);
    this.searchQuery = '';
    this.applySearch();
  }

  /** Active ou désactive le regroupement de l'Organizer (`null` : retour aux groupes de la config). */
  setGroupBy(key: string | null): void {
    const known = this.config?.organizer?.groupBy?.some(def => def.key === key) === true;
    const next = known ? key : null;
    if (next === this.groupByKey) return;
    this.groupByKey = next;
    this.refreshWithFeedback();
    this.groupByChange.emit(next);
  }

  /** Empile les items d'un même groupe sur une lane, ou donne à chaque item sa lane (sans effet sans regroupement actif). */
  setStacked(stacked: boolean): void {
    if (stacked === this.stacked) return;
    this.stacked = stacked;
    this.refreshWithFeedback();
    this.stackedChange.emit(stacked);
  }

  async toggleFullscreen(): Promise<void> {
    try {
      await FullscreenManager.toggle(this.el.nativeElement);
    } catch {
      // plein écran refusé par le navigateur : l'état reste inchangé
    }
    this.onFullscreenChange();
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    const active = FullscreenManager.isActive(this.el.nativeElement);
    if (active === this.isFullscreen) return;
    this.isFullscreen = active;
    this.attachOverlays(active);
    this.zone.runOutsideAngular(() => {
      this.applyOptions();
      this.timeline?.redraw();
    });
    this.refreshOrganizer();
    this.cdr.markForCheck();
  }

  onOrganizerViewChange(event: OrganizerButtonEvent): void {
    if (event.type === 'fieldToggled') {
      this.selectField(event.state.visibleFields ?? []);
    } else if (event.type === 'groupBySelected') {
      const key = event.state.selectedGroupBy ?? null;
      // Cliquer sur le groupe actif émet une clé vide : sans retrait autorisé, on resynchronise l'organizer.
      if (key === null && this.config?.organizer?.allowUngroup === false) {
        this.refreshOrganizer();
        return;
      }
      this.setGroupBy(key === this.groupByKey ? null : key);
    } else if (event.type === 'stackToggled') {
      this.setStacked(event.state.stacked !== false);
    } else if (event.type === 'sliceSelected') {
      const shown = new Set(event.state.selectedSlices ?? []);
      this.setHiddenFilters(new Set(this.filterDefs.filter(f => !shown.has(f.key)).map(f => f.key)));
    }
  }

  /** Reçoit la sélection normalisée du panneau (valeurs inexistantes retirées) à chaque changement. */
  onFilterSelectionChange(active: string[][]): void {
    const selection = presetToSelection(this.filterSlices.keys, active);
    if (sameSelection(selection, this.filterSelection)) return;
    this.filterSelection = selection;
    this.refreshWithFeedback();
    this.filtersChange.emit(this.cloneSelection());
  }

  onFilterPanelCollapse(collapsed: boolean): void {
    this.filtersCollapsed = collapsed;
    this.cdr.markForCheck();
  }

  /** Bouton de la toolbar : rouvre le panneau replié (l'état est propagé par `collapsedChange`). */
  expandFilterPanel(): void {
    this.slicePanelRef?.togglePanel();
  }

  /** Affiche ou retire des filtres du panneau ; la sélection d'un filtre retiré est abandonnée. */
  private setHiddenFilters(hidden: Set<string>): void {
    this.hiddenFilters = hidden;
    const selection = sanitizeSelection(this.filterSelection, this.filterDefs, hidden);
    const changed = !sameSelection(selection, this.filterSelection);
    this.filterSelection = selection;
    this.rebuildFilterPanel(false);
    this.refreshWithFeedback();
    if (changed) this.filtersChange.emit(this.cloneSelection());
  }

  private cloneSelection(): TimelineFilterSelection {
    return Object.fromEntries(Object.entries(this.filterSelection).map(([key, values]) => [key, [...values]]));
  }

  /**
   * Recalcule les slices du panneau. Les données du panneau ne sont renouvelées qu'avec `refreshData`
   * (il reconstruit ses catégories à chaque nouvelle référence).
   */
  private rebuildFilterPanel(refreshData = true): void {
    if (refreshData) this.filterPanelData = [...(this.data ?? [])];
    this.filterSlices = buildFilterSlices(this.filterDefs, this.hiddenFilters, this.filterPanelData);
    if (this.presetPending) {
      this.presetKeys = selectionToPreset(this.filterSlices.keys, this.filterSelection);
      this.presetPending = false;
    }
    this.cdr.markForCheck();
  }

  /** Recalcule items, groupes et Organizer hors zone, puis demande un rafraîchissement du template. */
  private refreshAndRender(): void {
    // sans config, ou tant que la création est différée, `ngOnChanges` ou `mount` feront le calcul
    if (this.config && (this.timeline || !this.busy)) this.zone.runOutsideAngular(() => this.syncAll());
    this.cdr.markForCheck();
  }

  /** Rafraîchissement demandé par un menu ou le panneau : différé pour les gros volumes. */
  private refreshWithFeedback(): void {
    if (!this.timeline || !this.isHeavy) {
      this.refreshAndRender();
      return;
    }
    this.refreshOrganizer();
    this.afterPaint(() => this.refreshAndRender());
  }

  private syncAll(): void {
    this.computeItems();
    this.detachRegroupedItems();
    this.syncGroups();
    if (this.timeline && this.hasGroups !== this.groupsBound) {
      this.timeline.setGroups(this.hasGroups ? this.groups : (null as unknown as DataSet<DataGroup>));
      this.groupsBound = this.hasGroups;
    }
    this.renderItems();
    this.refreshOrganizer();
  }

  private refreshOrganizer(): void {
    if (!this.showOrganizer) return;
    const organizer = this.config.organizer;
    const menus = organizer?.enabled === true;
    const fullscreen = menus && organizer.fullscreen !== false && FullscreenManager.isSupported(this.el.nativeElement);
    const hasFilters = menus && this.filterDefs.length > 0;
    this.organizerConfig = {
      fields: menus && this.fieldDefs.length ? this.fieldDefs.map(({ key, label, icon }) => ({ id: key, label, icon })) : undefined,
      groups: menus && organizer.groupBy?.length ? organizer.groupBy.map(({ key, label, icon }) => ({ id: key, label, icon })) : undefined,
      slices: hasFilters ? this.filterDefs.map(({ key, label, icon }) => ({ id: key, label, icon })) : undefined,
      showStack: menus && organizer.showStack === true,
      buttonLabel: organizer?.buttonLabel,
      buttonIcon: organizer?.buttonIcon,
      showButtonIcon: organizer?.showButtonIcon,
      showActions: fullscreen,
      actions: { showCopy: false, showFullscreen: true },
      onToggleFullscreen: fullscreen ? () => this.toggleFullscreen() : undefined,
      isFullscreen: this.isFullscreen,
      showExport: this.showExport,
      onExport: () => this.exportCsv(),
      showPreferences: this.showPreferences,
      hasSavedPreferences: this.hasSavedPreferences,
      onPreferencesSave: () => this.savePreferences(),
      onPreferencesClear: () => this.clearPreferences(),
    };
    this.organizerState = {
      visibleFields: this.selectedField ? [this.selectedField] : [],
      selectedGroupBy: this.groupByKey ?? undefined,
      stacked: this.stacked,
      selectedSlices: this.filterDefs.filter(f => !this.hiddenFilters.has(f.key)).map(f => f.key),
    };
  }

  /** Exporte en CSV les items affichés (après filtres et recherche, y compris hors de la plage visible). */
  exportCsv(): void {
    const config = this.config?.export;
    if (config?.enabled !== true) return;
    const groupLabels = new Map<TimelineId, string>();
    for (const group of this.groups.get()) groupLabels.set(group.id, String(group.content ?? group.id));
    const csv = buildTimelineCsv({
      items: this.searchedItems,
      rows: this.rows,
      types: this.types,
      groupLabels,
      columns: config.columns,
      headers: {
        id: this.i18n.exportId, label: this.i18n.exportLabel, start: this.i18n.exportStart,
        end: this.i18n.exportEnd, group: this.i18n.exportGroup, type: this.i18n.exportType,
      },
    });
    downloadCsv(csv, config.filename ?? 'timeline.csv');
  }

  /** Mémorise les filtres, les champs, le regroupement et l'option « Empiler ». */
  savePreferences(): void {
    if (!this.preferences) return;
    this.preferences.save({
      filters: this.cloneSelection(),
      hiddenFilters: [...this.hiddenFilters],
      fields: this.selectedField ? [this.selectedField] : [],
      groupBy: this.groupByKey,
      stacked: this.config.organizer?.showStack ? this.stacked : undefined,
    });
    this.hasSavedPreferences = true;
    this.refreshOrganizer();
    this.showStatus(this.i18n.preferencesSaved);
  }

  /** Efface la vue mémorisée et revient aux valeurs initiales de la config. */
  clearPreferences(): void {
    if (!this.preferences) return;
    this.preferences.clear();
    this.hasSavedPreferences = false;
    this.applyInitialFilters(true);
    this.applyInitialFields(true);
    this.applyInitialGroupBy(true);
    const wasStacked = this.stacked;
    this.applyInitialStacked(true);
    this.rebuildFilterPanel(false);
    this.refreshAndRender();
    this.filtersChange.emit(this.cloneSelection());
    this.groupByChange.emit(this.groupByKey);
    if (this.stacked !== wasStacked) this.stackedChange.emit(this.stacked);
    this.showStatus(this.i18n.preferencesCleared);
  }

  private showStatus(message: string): void {
    clearTimeout(this.statusTimer);
    this.statusMessage = message;
    this.cdr.markForCheck();
    this.statusTimer = setTimeout(() => {
      this.statusMessage = null;
      this.cdr.markForCheck();
    }, STATUS_MESSAGE_MS);
  }

  /** Le gestionnaire suit `preferences.id` ; une vue sauvegardée prime sur les valeurs initiales de la config au premier chargement. */
  private syncPreferences(): void {
    const id = this.showPreferences ? this.config.preferences!.id : undefined;
    if (id === undefined) {
      this.preferences = null;
      this.hasSavedPreferences = false;
      return;
    }
    if (this.preferences && this.preferencesId === id) return;
    this.preferencesId = id;
    this.preferences = new TimelinePreferencesManager(id);
    const saved = this.preferences.load();
    this.hasSavedPreferences = saved !== null;
    if (!saved) return;
    const knownFilters = new Set(this.filterDefs.map(f => f.key));
    this.hiddenFilters = new Set(saved.hiddenFilters.filter(key => knownFilters.has(key)));
    this.filterSelection = sanitizeSelection(saved.filters, this.filterDefs, this.hiddenFilters);
    this.presetPending = true;
    if (saved.fields) {
      const knownFields = new Set(this.fieldDefs.map(f => f.key));
      this.selectedField = saved.fields.find(key => knownFields.has(key)) ?? this.selectedField;
    }
    this.groupByKey = this.config.organizer?.groupBy?.some(def => def.key === saved.groupBy) ? saved.groupBy : null;
    if (this.config.organizer?.showStack && saved.stacked !== undefined) this.stacked = saved.stacked;
  }

  /**
   * Filtres affichés et sélection : valeurs de la config au premier affichage, puis à chaque fois qu'elles changent.
   * Un filtre n'est affiché au chargement que s'il a une sélection initiale et n'est pas `hidden`.
   */
  private applyInitialFilters(force = false): void {
    const defs = resolveFilterDefs(this.config, this.i18n.filterType);
    this.filterDefs = defs;
    const filterSignature = defs.map(d => `${d.key}:${d.hidden ? 1 : 0}`).join('\u0000');
    const initial = this.config?.organizer?.initialFilters;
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

  /** Champ affiché : valeur de la config au premier affichage, puis à chaque fois qu'elle change. */
  private applyInitialFields(force = false): void {
    const defs = this.config?.organizer?.fields ?? [];
    this.fieldDefs = defs;
    const signature = defs.map(f => `${f.key}:${f.visible === false ? 0 : 1}`).join('\u0000');
    if (!force && signature === this.fieldSignature) return;
    this.fieldSignature = signature;
    this.selectedField = (defs.find(f => f.visible !== false) ?? defs[0])?.key ?? null;
  }

  /**
   * Sélection unique : le champ nouvellement coché remplace le précédent.
   * Décocher le champ actif n'a pas d'effet, puisqu'un champ reste toujours sélectionné.
   */
  private selectField(requested: string[]): void {
    const previous = this.selectedField;
    const next = requested.find(key => key !== previous && this.fieldDefs.some(f => f.key === key));
    if (next === undefined) {
      this.refreshOrganizer();
      return;
    }
    this.selectedField = next;
    this.refreshAndRender();
  }


  /** `defaultGroupBy` est appliqué au premier affichage, puis à chaque fois qu'il change. */
  private applyInitialGroupBy(force = false): void {
    const initial = this.config?.organizer?.defaultGroupBy;
    if (!force && initial === this.lastDefaultGroupBy) return;
    this.lastDefaultGroupBy = initial;
    this.groupByKey = this.config?.organizer?.groupBy?.some(def => def.key === initial) ? initial! : null;
  }

  /** `defaultStacked` est appliqué au premier affichage, puis à chaque fois qu'il change. */
  private applyInitialStacked(force = false): void {
    const initial = this.config?.organizer?.defaultStacked;
    if (!force && initial === this.lastDefaultStacked) return;
    this.lastDefaultStacked = initial;
    this.stacked = initial !== false;
  }

  /** `initialQuery` est appliquée au premier affichage, puis à chaque fois qu'elle change. */
  private applyInitialQuery(): void {
    const initial = this.config?.search?.initialQuery;
    if (initial === this.lastInitialQuery) return;
    this.lastInitialQuery = initial;
    clearTimeout(this.searchTimer);
    this.searchQuery = initial ?? '';
    this.appliedQuery = normalizeSearchQuery(this.searchQuery);
  }

  private applySearch(): void {
    const query = normalizeSearchQuery(this.searchQuery);
    const changed = query !== this.appliedQuery;
    this.appliedQuery = query;
    this.refreshAndRender();
    if (changed) this.searchChange.emit(query);
  }

  private buildOptions(): TimelineOptions {
    const options = mergeDeep({}, DEFAULT_OPTIONS, this.config?.options ?? {}) as TimelineOptions;
    if (this.isFullscreen) options.height = '100%';
    else if (this.config?.height) options.height = this.config.height;
    return options;
  }

  /** vis-timeline fusionne les options : une option retirée de la config n'est réinitialisée qu'en recréant l'instance. */
  private applyOptions(): void {
    const options = this.buildOptions();
    const paths = collectOptionPaths(options);
    const removed = [...this.optionPaths].some(path => !paths.has(path));
    this.optionPaths = paths;
    if (!removed) {
      this.timeline?.setOptions(options);
      return;
    }
    const range = this.timeline?.getWindow();
    this.timeline?.destroy();
    this.timeline = undefined;
    this.customTimeIds = [];
    this.mountTimeline(options, range);
  }

  /** Crée l'instance vis-timeline (en reprenant `range` si l'appelant n'impose ni `start` ni `end`). */
  private mountTimeline(options: TimelineOptions, range?: { start: Date; end: Date }): void {
    this.stopScrollAnimation();
    this.showScrollTop = false;
    this.showScrollBottom = false;
    this.verticalMoved = false;
    this.optionPaths = collectOptionPaths(options);
    if (range && options.start === undefined && options.end === undefined) {
      options.start = range.start;
      options.end = range.end;
    }
    this.drawn = false;
    // vis ne révèle la timeline qu'au dessin qui suit `rangechanged` (émis 200 ms après le cadrage) : sans ce
    // redessin, il faut attendre le prochain rafraîchissement de la barre « maintenant », jusqu'à 1 s.
    const reveal = (): void => timeline.redraw();
    const { onInitialDrawComplete } = options;
    const timeline: Timeline = new Timeline(this.host.nativeElement, this.items, {
      ...options,
      onInitialDrawComplete: () => {
        if (this.timeline !== timeline) return;
        timeline.off('rangechanged', reveal);
        this.zone.run(() => {
          this.drawn = true;
          this.cdr.markForCheck();
        });
        onInitialDrawComplete?.();
      },
    });
    timeline.on('rangechanged', reveal);
    this.timeline = timeline;
    if (this.hasGroups) timeline.setGroups(this.groups);
    this.groupsBound = this.hasGroups;
    this.syncCustomTimes();
    this.bindEvents(timeline);
  }

  private get activeGroupBy(): TimelineGroupByDef<T> | undefined {
    return this.groupByKey === null ? undefined : this.config.organizer?.groupBy?.find(def => def.key === this.groupByKey);
  }

  /** Met à jour le DataSet par différence pour que vis-timeline conserve la plage visible. */
  private syncData(): void {
    this.computeItems();
    this.renderItems();
  }

  /** Recalcule les items (sans les pousser dans le DataSet) à partir de la config, des données et des filtres. */
  private computeItems(): void {
    const groupBy = this.activeGroupBy;
    const provider = groupBy ? applyGroupBy(this.config.item, groupBy) : this.config.item;
    const mapped = mapTimelineItems(provider, this.data, {
      inProgress: this.config.inProgress,
      legendType: this.config.legend?.type,
      fields: this.fieldDefs.filter(f => f.key === this.selectedField),
    });
    this.warnDuplicateIds(mapped.duplicateIds);
    this.rows = mapped.rows;
    this.types = mapped.types;
    const unstacked = groupBy && !this.stacked
      ? unstackItems(mapped.items, mapped.rows, groupBy, groupBy.fallbackLabel ?? this.i18n.groupUnknown)
      : null;
    this.unstackedGroups = unstacked?.groups ?? null;
    this.allItems = unstacked?.items ?? mapped.items;
    this.hasInProgress = mapped.hasInProgress;
    this.filterPredicate = buildFilterPredicate(this.filterDefs, this.hiddenFilters, this.filterSelection);
    const filtered = filterItemsByRows(this.allItems, this.rows, this.filterPredicate);
    this.searchedItems = this.appliedQuery
      ? filterItemsByQuery(filtered, this.rows, this.appliedQuery, this.config.search?.searchFields)
      : filtered;
    this.matchedCount = this.searchedItems.length;
  }

  /**
   * vis-timeline ne déplace pas un item vers un autre groupe, et un item mis à jour avant la création de son groupe
   * n'est plus dessiné : les items dont le groupe change sont retirés, puis rajoutés une fois les groupes à jour.
   */
  private detachRegroupedItems(): void {
    const known = this.pushed.get(this.items);
    if (!known?.size) return;
    const nextGroups = new Map(this.searchedItems.map(item => [item.id as TimelineId, item.group]));
    const regrouped = [...known].filter(([id, previous]) => nextGroups.has(id) && (previous as DataItem).group !== nextGroups.get(id));
    if (!regrouped.length) return;
    const ids = regrouped.map(([id]) => id);
    this.items.remove(ids);
    ids.forEach(id => known.delete(id));
  }

  private warnDuplicateIds(ids: TimelineId[]): void {
    const signature = ids.join('\u0000');
    if (signature === this.duplicateSignature) return;
    this.duplicateSignature = signature;
    if (ids.length && isDevMode()) {
      const shown = ids.slice(0, 5).join(', ') + (ids.length > 5 ? `… (+${ids.length - 5})` : '');
      console.warn(`[jquery-timeline] Identifiants d'item en double, seule la dernière ligne est conservée : ${shown}`);
    }
  }

  private get windowingActive(): boolean {
    return this.fitted && !!this.timeline && isWindowingActive(this.config.windowing, this.searchedItems.length);
  }

  /**
   * Avant le premier cadrage, tous les items sont chargés (`fit()` s'appuie sur le DataSet) ;
   * ensuite, au-delà du seuil, seuls les items de la plage visible le sont (et les items sélectionnés,
   * pour que la sélection survive à un déplacement).
   */
  private renderItems(): void {
    const timeline = this.timeline;
    if (!timeline || !this.windowingActive) {
      this.syncDataSet(this.items, this.searchedItems);
      return;
    }
    const visible = filterItemsByRange(this.searchedItems, timeline.getWindow(), this.config.windowing?.padding ?? DEFAULT_WINDOWING_PADDING);
    const selection = new Set<TimelineId>(timeline.getSelection());
    if (selection.size) {
      for (const item of visible) selection.delete(item.id as TimelineId);
      if (selection.size) visible.push(...this.searchedItems.filter(item => selection.has(item.id as TimelineId)));
    }
    this.syncDataSet(this.items, visible);
  }

  private syncGroups(): void {
    const groupBy = this.activeGroupBy;
    const fallbackLabel = groupBy?.fallbackLabel ?? this.i18n.groupUnknown;
    const defs = groupBy
      ? this.unstackedGroups ?? buildGroupsFromItems(this.allItems, this.rows, groupBy, fallbackLabel)
      : this.config.groups;
    // `order` explicite : sinon une lane masquée puis réaffichée est placée en bas par vis-timeline.
    const groups = withGroupTitles(buildTimelineGroups(defs)).map((group, order) => ({ order, ...group }));
    this.hasGroups = groups.length > 0;
    const hideBySearch = this.appliedQuery !== '' && this.config.search?.hideEmptyGroups !== false;
    const hideByFilters = this.filterPredicate !== null && this.config.organizer?.hideEmptyGroups !== false;
    this.syncDataSet(this.groups, hideBySearch || hideByFilters ? filterGroupsByItems(groups, this.searchedItems) : groups);
  }

  private syncCustomTimes(): void {
    const timeline = this.timeline;
    if (!timeline) return;
    const next = this.config.customTimes ?? [];
    const nextIds = new Set(next.map(c => c.id));
    for (const id of this.customTimeIds.filter(id => !nextIds.has(id))) timeline.removeCustomTime(id);
    const known = new Set(this.customTimeIds);
    for (const { id, time, title } of next) {
      if (known.has(id)) timeline.setCustomTime(time, id);
      else timeline.addCustomTime(time, id);
      if (title !== undefined) timeline.setCustomTimeTitle(title, id);
    }
    this.customTimeIds = next.map(c => c.id);
  }

  private syncDataSet<D extends { id?: TimelineId }>(set: DataSet<any, any>, next: D[]): void {
    let known = this.pushed.get(set);
    if (!known) {
      known = new Map();
      this.pushed.set(set, known);
    }
    const nextIds = new Set(next.map(d => d.id as TimelineId));
    const stale = [...known.keys()].filter(id => !nextIds.has(id));
    if (stale.length) {
      set.remove(stale);
      stale.forEach(id => known!.delete(id));
    }
    const changed = next.filter(d => {
      const previous = known!.get(d.id as TimelineId);
      known!.set(d.id as TimelineId, d);
      return previous === undefined || !sameEntry(previous, d);
    });
    if (changed.length) set.update(changed);
  }

  /** vis-timeline ne cadre la vue qu'à la création : on cadre à la première arrivée de données. */
  private fitIfNeeded(): void {
    if (this.fitted || !this.timeline || this.searchedItems.length === 0) return;
    const { start, end } = this.config.options ?? {};
    if (start === undefined && end === undefined) {
      this.fitAll();
    } else {
      this.fitted = true;
      this.renderItems();
    }
  }

  /** Charge tous les items (`fit()` s'appuie sur le DataSet), cadre la vue, puis réactive le windowing. */
  private fitAll(): void {
    if (!this.timeline) return;
    this.fitted = false;
    this.renderItems();
    this.timeline.fit({ animation: false });
    this.fitted = true;
    this.renderItems();
  }

  private bindEvents(timeline: Timeline): void {
    // les clics sur un cluster ou sur le fond n'ont pas de ligne source : ils ne sont pas émis
    const itemEvent = (props: any): TimelineItemEvent<T> | null =>
      props?.item == null || !this.rows.has(props.item) ? null : { id: props.item, row: this.rows.get(props.item), event: props.event };

    timeline.on('click', props => {
      const event = itemEvent(props);
      if (event) this.zone.run(() => this.itemClick.emit(event));
    });
    timeline.on('doubleClick', props => {
      const event = itemEvent(props);
      if (event) this.zone.run(() => this.itemDoubleClick.emit(event));
    });
    timeline.on('rangechange', () => this.scheduleWindowingRefresh());
    timeline.on('rangechanged', props => {
      clearTimeout(this.rangeTimer);
      this.rangeTimer = undefined;
      this.renderItems();
      this.zone.run(() => this.rangeChange.emit({ start: props.start, end: props.end, byUser: props.byUser }));
    });
    // `scroll` (molette) et `verticalDrag` (glisser) ne sont émis que par l'utilisateur : ils activent la bulle ; `changed` suit chaque redessin
    timeline.on('scroll', () => this.onUserVerticalMove());
    timeline.on('verticalDrag', () => this.onUserVerticalMove());
    timeline.on('changed', () => this.updateScrollTopVisibility());
  }

  private onUserVerticalMove(): void {
    this.stopScrollAnimation();
    this.verticalMoved = true;
    this.updateScrollTopVisibility();
  }

  /**
   * Affiche les boutons de défilement une fois que l'utilisateur a déplacé la timeline verticalement : « retour en haut »
   * tant qu'elle n'est pas tout en haut, « aller en bas » tant qu'elle n'est pas tout en bas. Le décalage automatique de vis
   * lors de la croissance du contenu ne les active donc pas.
   */
  private updateScrollTopVisibility(): void {
    const vertical = this.timeline ? this.verticalScroll : undefined;
    const offset = vertical?.getScrollTop() ?? 0;
    const visible = this.verticalMoved && offset < 0;
    const bottomVisible = this.verticalMoved && offset > (vertical?.getScrollTopMin() ?? 0);
    if (visible === this.showScrollTop && bottomVisible === this.showScrollBottom) return;
    this.zone.run(() => {
      this.showScrollTop = visible;
      this.showScrollBottom = bottomVisible;
      this.cdr.markForCheck();
    });
  }

  /** Ramène la timeline tout en haut par une animation (ease-out). */
  scrollToTop(): void {
    this.animateVerticalScroll(() => 0);
  }

  /** Amène la timeline tout en bas par une animation (ease-out). */
  scrollToBottom(): void {
    this.animateVerticalScroll(() => this.verticalScroll.getScrollTopMin());
  }

  /**
   * Anime le défilement vertical vers `target`. La cible est relue à chaque frame : vis finalise la hauteur du contenu
   * pendant les redessins, donc le bas de la timeline peut encore évoluer pendant l'animation.
   */
  private animateVerticalScroll(target: () => number): void {
    if (!this.timeline) return;
    this.stopScrollAnimation();
    const vertical = this.verticalScroll;
    const from = vertical.getScrollTop();
    const startedAt = performance.now();
    const step = (now: number): void => {
      const progress = Math.min(Math.max((now - startedAt) / SCROLL_DURATION_MS, 0), 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const to = target();
      vertical.setScrollTop(from + (to - from) * eased);
      vertical.redraw();
      this.scrollFrame = progress < 1 ? requestAnimationFrame(step) : undefined;
    };
    this.scrollFrame = requestAnimationFrame(step);
  }

  private stopScrollAnimation(): void {
    if (this.scrollFrame === undefined) return;
    cancelAnimationFrame(this.scrollFrame);
    this.scrollFrame = undefined;
  }

  private get verticalScroll(): { getScrollTop(): number; getScrollTopMin(): number; setScrollTop(value: number): void; redraw(): void } {
    const timeline = this.timeline as unknown as VisVerticalScroll;
    return {
      getScrollTop: () => timeline._getScrollTop(),
      getScrollTopMin: () => timeline.props.scrollTopMin,
      setScrollTop: value => timeline._setScrollTop(value),
      redraw: () => timeline._redraw(),
    };
  }

  /** Pendant un déplacement de la plage, recharge les items visibles au plus toutes les `WINDOWING_REFRESH_MS`. */
  private scheduleWindowingRefresh(): void {
    if (this.rangeTimer !== undefined || !this.windowingActive) return;
    this.rangeTimer = setTimeout(() => {
      this.rangeTimer = undefined;
      if (this.timeline) this.renderItems();
    }, WINDOWING_REFRESH_MS);
  }

  /** Rafraîchit la fin « maintenant » des items en cours à intervalle régulier (`inProgress.refreshMs`). */
  private syncProgressTimer(): void {
    const config = this.config?.inProgress;
    const live = config?.enabled === true && (config.end === undefined || config.end === 'now');
    const interval = live && config.refreshMs !== undefined && config.refreshMs > 0 ? config.refreshMs : undefined;
    if (interval === this.progressMs) return;
    clearInterval(this.progressTimer);
    this.progressTimer = undefined;
    this.progressMs = interval;
    if (interval === undefined) return;
    this.progressTimer = setInterval(() => {
      if (this.config && this.hasInProgress && !document.hidden) this.syncData();
    }, interval);
  }

  private observeResize(): void {
    if (typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver(() => {
      if (this.resizeFrame !== undefined) return;
      this.resizeFrame = requestAnimationFrame(() => {
        this.resizeFrame = undefined;
        this.timeline?.redraw();
      });
    });
    this.resizeObserver.observe(this.host.nativeElement);
  }
}
