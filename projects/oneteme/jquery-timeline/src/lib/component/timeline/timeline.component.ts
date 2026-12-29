import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, HostBinding,
  HostListener, inject, Input, isDevMode, NgZone, OnChanges, OnDestroy, Output, SimpleChanges, ViewChild, ViewEncapsulation,
} from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { OverlayContainer } from '@angular/cdk/overlay';
import { MatIconModule } from '@angular/material/icon';
import { FullscreenManager } from '@oneteme/jquery-core';
import {
  OrganizerButtonComponent, OrganizerButtonEvent, OrganizerConfig, OrganizerState, SlicePanelComponent,
} from '@oneteme/jquery-organizer';
import { DataSet } from 'vis-data';
import { DataGroup, DataItem, Timeline, TimelineOptions } from 'vis-timeline';
import { TimelineId, TimelineItemEvent, TimelineProvider, TimelineRangeEvent } from '../../model/jquery-timeline.model';
import { JQTL_I18N, JqtlI18n, resolveTimelineI18n } from '../../jqtl-i18n.token';
import { DataSetSync } from '../../service/timeline-dataset';
import { buildTimelineCsv, downloadCsv, groupLabelText } from '../../service/timeline-export';
import {
  buildFilterSlices, presetToSelection, selectionToPreset, TimelineFilterSelection, TimelineFilterSlices,
} from '../../service/timeline-filters';
import {
  buildTimelineLanes, buildTimelineModel, emptyTimelineModel, TimelineModel, TimelineModelInput,
} from '../../service/timeline-model';
import { buildOrganizerConfig, buildOrganizerState } from '../../service/timeline-organizer';
import { TimelinePreferencesManager } from '../../service/timeline-preferences';
import { normalizeSearchQuery } from '../../service/timeline-search';
import { TimelineVerticalScroll } from '../../service/timeline-vertical-scroll';
import { TimelineViewState } from '../../service/timeline-view-state';
import { buildTimelineOptions, collectOptionPaths, createTimeline } from '../../service/timeline-vis';
import { DEFAULT_WINDOWING_PADDING, filterItemsByRange, isWindowingActive } from '../../service/timeline-windowing';

const DEFAULT_SEARCH_DEBOUNCE_MS = 200;
const STATUS_MESSAGE_MS = 4000;
/** Délai minimal entre deux rechargements du windowing pendant un déplacement de la plage. */
const WINDOWING_REFRESH_MS = 150;
/** Au-delà, le calcul est différé d'une image : le squelette est affiché avant que le navigateur ne soit bloqué. */
const HEAVY_ROWS = 300;
/** Lignes du squelette de chargement : position et largeur de chaque barre, en %. Répétées pour remplir les grandes hauteurs. */
const SKELETON_BARS = [
  { left: 2, width: 38 }, { left: 14, width: 22 }, { left: 30, width: 46 }, { left: 10, width: 16 },
  { left: 52, width: 28 }, { left: 38, width: 40 }, { left: 66, width: 18 }, { left: 24, width: 34 },
];

@Component({
  selector: 'jquery-timeline',
  standalone: true,
  imports: [NgFor, NgIf, MatIconModule, OrganizerButtonComponent, SlicePanelComponent],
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
  private readonly items = new DataSet<DataItem>();
  private readonly groups = new DataSet<DataGroup>();
  private readonly itemSync = new DataSetSync<DataItem>(this.items);
  private readonly groupSync = new DataSetSync<DataGroup>(this.groups);
  /** Filtres, champ, regroupement et « Empiler » choisis. */
  private readonly view = new TimelineViewState<T>();
  private model: TimelineModel<T> = emptyTimelineModel<T>();
  private readonly scroll = new TimelineVerticalScroll(
    () => this.timeline,
    (showTop, showBottom) => this.zone.run(() => {
      this.showScrollTop = showTop;
      this.showScrollBottom = showBottom;
      this.cdr.markForCheck();
    }),
  );
  private preferences: TimelinePreferencesManager | null = null;
  private preferencesId?: string;
  private hasSavedPreferences = false;
  private statusTimer?: ReturnType<typeof setTimeout>;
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
  private optionPaths = new Set<string>();
  private duplicateSignature = '';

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
  get filtersOpen(): boolean { return this.view.shownFilterKeys.length > 0; }
  get filtersVisible(): boolean { return this.showFilters && this.filtersOpen && !this.filtersCollapsed; }
  get showFilterExpandBtn(): boolean { return this.showFilters && this.filtersOpen && this.filtersCollapsed; }
  get organizerHideMenuValues(): boolean { return this.config?.organizer?.hideMenuValues === true; }

  get searchPlaceholder(): string { return this.config?.search?.placeholder ?? this.i18n.searchPlaceholder; }

  /** Attente des données, calcul différé, ou premier dessin d'items par vis-timeline. */
  get showSkeleton(): boolean {
    if (this.loading || this.data == null || this.busy) return true;
    return !this.drawn && this.model.shownItems.length > 0;
  }

  get loadingLabel(): string { return this.config?.labels?.loading ?? this.i18n.loadingState; }

  private get isHeavy(): boolean { return (this.data?.length ?? 0) > HEAVY_ROWS; }

  /** Message d'état vide ; `null` tant que les données ne sont pas fournies ou si au moins un item est affiché. */
  get emptyMessage(): string | null {
    if (this.data == null || !this.config) return null;
    if (this.model.items.length === 0) return this.config?.labels?.empty ?? this.i18n.emptyState;
    if (this.model.shownItems.length === 0) return this.config?.labels?.noResults ?? this.i18n.noResults;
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
        this.applyConfig();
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

  private applyConfig(): void {
    this.applyInitialQuery();
    this.view.applyConfig(this.config, this.i18n.filterType);
    this.syncPreferences();
  }

  /** Applique la config puis crée la timeline, après une image pour les gros volumes. */
  private initialize(): void {
    this.applyConfig();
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
        this.mountTimeline(buildTimelineOptions(this.config, this.isFullscreen));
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
    this.scroll.stop();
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
    const next = this.view.knownGroupBy(this.config, key);
    if (next === this.view.groupByKey) return;
    this.view.groupByKey = next;
    this.refreshWithFeedback();
    this.groupByChange.emit(next);
  }

  /** Empile les items d'un même groupe sur une lane, ou donne à chaque item sa lane (sans effet sans regroupement actif). */
  setStacked(stacked: boolean): void {
    if (stacked === this.view.stacked) return;
    this.view.stacked = stacked;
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
      if (this.view.selectField(event.state.visibleFields ?? [])) this.refreshAndRender();
      else this.refreshOrganizer();
    } else if (event.type === 'groupBySelected') {
      const key = event.state.selectedGroupBy ?? null;
      // Cliquer sur le groupe actif émet une clé vide : sans retrait autorisé, on resynchronise l'organizer.
      if (key === null && this.config?.organizer?.allowUngroup === false) {
        this.refreshOrganizer();
        return;
      }
      this.setGroupBy(key === this.view.groupByKey ? null : key);
    } else if (event.type === 'stackToggled') {
      this.setStacked(event.state.stacked !== false);
    } else if (event.type === 'sliceSelected') {
      this.showOnlyFilters(new Set(event.state.selectedSlices ?? []));
    }
  }

  /** Reçoit la sélection normalisée du panneau (valeurs inexistantes retirées) à chaque changement. */
  onFilterSelectionChange(active: string[][]): void {
    if (!this.view.setSelection(presetToSelection(this.filterSlices.keys, active))) return;
    this.refreshWithFeedback();
    this.filtersChange.emit(this.view.cloneSelection());
  }

  onFilterPanelCollapse(collapsed: boolean): void {
    this.filtersCollapsed = collapsed;
    this.cdr.markForCheck();
  }

  /** Bouton de la toolbar : rouvre le panneau replié (l'état est propagé par `collapsedChange`). */
  expandFilterPanel(): void {
    this.slicePanelRef?.togglePanel();
  }

  private showOnlyFilters(shown: ReadonlySet<string>): void {
    const selectionChanged = this.view.showOnlyFilters(shown);
    this.rebuildFilterPanel(false);
    this.refreshWithFeedback();
    if (selectionChanged) this.filtersChange.emit(this.view.cloneSelection());
  }

  /**
   * Recalcule les slices du panneau. Les données du panneau ne sont renouvelées qu'avec `refreshData`
   * (il reconstruit ses catégories à chaque nouvelle référence).
   */
  private rebuildFilterPanel(refreshData = true): void {
    if (refreshData) this.filterPanelData = [...(this.data ?? [])];
    this.filterSlices = buildFilterSlices(this.view.filterDefs, this.view.hiddenFilters, this.filterPanelData);
    if (this.view.presetPending) {
      this.presetKeys = selectionToPreset(this.filterSlices.keys, this.view.filterSelection);
      this.view.presetPending = false;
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
    this.itemSync.detachRegrouped(this.model.shownItems);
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
    this.organizerConfig = buildOrganizerConfig(this.config, this.view, {
      isFullscreen: this.isFullscreen,
      fullscreenSupported: FullscreenManager.isSupported(this.el.nativeElement),
      showExport: this.showExport,
      showPreferences: this.showPreferences,
      hasSavedPreferences: this.hasSavedPreferences,
      onToggleFullscreen: () => this.toggleFullscreen(),
      onExport: () => this.exportCsv(),
      onPreferencesSave: () => this.savePreferences(),
      onPreferencesClear: () => this.clearPreferences(),
    });
    this.organizerState = buildOrganizerState(this.view);
  }

  /** Exporte en CSV les items affichés (après filtres et recherche, y compris hors de la plage visible). */
  exportCsv(): void {
    const config = this.config?.export;
    if (config?.enabled !== true) return;
    const groupLabels = new Map<TimelineId, string>();
    for (const group of this.groups.get()) groupLabels.set(group.id, groupLabelText(group.content ?? group.id));
    const csv = buildTimelineCsv({
      items: this.model.shownItems,
      rows: this.model.rows,
      types: this.model.types,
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
    this.preferences.save(this.view.snapshot(this.config));
    this.hasSavedPreferences = true;
    this.refreshOrganizer();
    this.showStatus(this.i18n.preferencesSaved);
  }

  /** Efface la vue mémorisée et revient aux valeurs initiales de la config. */
  clearPreferences(): void {
    if (!this.preferences) return;
    this.preferences.clear();
    this.hasSavedPreferences = false;
    const wasStacked = this.view.stacked;
    this.view.applyConfig(this.config, this.i18n.filterType, true);
    this.rebuildFilterPanel(false);
    this.refreshAndRender();
    this.filtersChange.emit(this.view.cloneSelection());
    this.groupByChange.emit(this.view.groupByKey);
    if (this.view.stacked !== wasStacked) this.stackedChange.emit(this.view.stacked);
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
    if (saved) this.view.restore(this.config, saved);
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

  /** vis-timeline fusionne les options : une option retirée de la config n'est réinitialisée qu'en recréant l'instance. */
  private applyOptions(): void {
    const options = buildTimelineOptions(this.config, this.isFullscreen);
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
    this.scroll.reset();
    this.showScrollTop = false;
    this.showScrollBottom = false;
    this.optionPaths = collectOptionPaths(options);
    if (range && options.start === undefined && options.end === undefined) {
      options.start = range.start;
      options.end = range.end;
    }
    this.drawn = false;
    const timeline = createTimeline(this.host.nativeElement, this.items, options, {
      isCurrent: instance => this.timeline === instance,
      onFirstDraw: () => this.zone.run(() => {
        this.drawn = true;
        this.cdr.markForCheck();
      }),
    });
    this.timeline = timeline;
    if (this.hasGroups) timeline.setGroups(this.groups);
    this.groupsBound = this.hasGroups;
    this.syncCustomTimes();
    this.bindEvents(timeline);
  }

  /** Met à jour le DataSet par différence pour que vis-timeline conserve la plage visible. */
  private syncData(): void {
    this.computeItems();
    this.renderItems();
  }

  private get modelInput(): TimelineModelInput<T> {
    return { config: this.config, data: this.data, view: this.view, query: this.appliedQuery, unknownGroupLabel: this.i18n.groupUnknown };
  }

  /** Recalcule les items (sans les pousser dans le DataSet) à partir de la config, des données et des filtres. */
  private computeItems(): void {
    this.model = buildTimelineModel(this.modelInput);
    this.warnDuplicateIds(this.model.duplicateIds);
    this.matchedCount = this.model.shownItems.length;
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
    return this.fitted && !!this.timeline && isWindowingActive(this.config.windowing, this.model.shownItems.length);
  }

  /**
   * Avant le premier cadrage, tous les items sont chargés (`fit()` s'appuie sur le DataSet) ;
   * ensuite, au-delà du seuil, seuls les items de la plage visible le sont (et les items sélectionnés,
   * pour que la sélection survive à un déplacement).
   */
  private renderItems(): void {
    const timeline = this.timeline;
    const items = this.model.shownItems;
    if (!timeline || !this.windowingActive) {
      this.itemSync.sync(items);
      return;
    }
    const visible = filterItemsByRange(items, timeline.getWindow(), this.config.windowing?.padding ?? DEFAULT_WINDOWING_PADDING);
    const selection = new Set<TimelineId>(timeline.getSelection());
    if (selection.size) {
      for (const item of visible) selection.delete(item.id as TimelineId);
      if (selection.size) visible.push(...items.filter(item => selection.has(item.id as TimelineId)));
    }
    this.itemSync.sync(visible);
  }

  private syncGroups(): void {
    const { hasGroups, groups } = buildTimelineLanes(this.model, this.modelInput);
    this.hasGroups = hasGroups;
    this.groupSync.sync(groups);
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

  /** vis-timeline ne cadre la vue qu'à la création : on cadre à la première arrivée de données. */
  private fitIfNeeded(): void {
    if (this.fitted || !this.timeline || this.model.shownItems.length === 0) return;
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
      props?.item == null || !this.model.rows.has(props.item)
        ? null
        : { id: props.item, row: this.model.rows.get(props.item), event: props.event };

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
    this.scroll.bind(timeline);
  }

  /** Ramène la timeline tout en haut par une animation (ease-out). */
  scrollToTop(): void {
    this.scroll.toTop();
  }

  /** Amène la timeline tout en bas par une animation (ease-out). */
  scrollToBottom(): void {
    this.scroll.toBottom();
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
      // pendant un recalcul différé, les lanes ne sont pas encore à jour : le recalcul actualisera aussi les items en cours
      if (this.config && !this.busy && this.model.hasInProgress && !document.hidden) this.syncData();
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
