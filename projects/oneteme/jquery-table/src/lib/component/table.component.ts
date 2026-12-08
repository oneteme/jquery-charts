import { CommonModule } from '@angular/common';
import { AfterContentInit, AfterViewChecked, AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ContentChildren, ElementRef, EventEmitter, HostBinding, HostListener, inject, Input, isDevMode, NgZone, OnChanges, OnDestroy, Output, QueryList, SimpleChanges, TemplateRef, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginator, MatPaginatorIntl, MatPaginatorModule } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatSort, MatSortModule } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { sanitizeSvgMarkup } from '@oneteme/jquery-core';
import { defer, Subject, Subscription, take, takeUntil } from 'rxjs';
import { TableColumnProvider, TableExportConfig, TablePreferencesConfig, TableProvider, TableViewConfig } from '../jquery-table.model';
import { JqtI18n, JQT_I18N, JQT_I18N_DEFAULTS } from '../jqt-i18n.token';
import { provideOrganizerI18nFromJqt } from '../jqt-organizer-i18n';
import { JqtCellDefDirective } from '../directive/jqt-cell-def.directive';
import { SliceConfig, SlicePanelComponent, OrganizerFacade, GroupByManager, OrganizerConfig, OrganizerButtonEvent, OrganizerState, OrganizerIconFontSet, ORGANIZER_I18N } from '@oneteme/jquery-organizer';
import { getFrenchPaginatorIntl, hashColumnKeys, humanizeKey, normalizeCellValue } from './table.utils';
import { buildColumnLookup, findMatchRanges, foldText, getSearchHighlight, matchesSearch, parseSearchQuery, SearchTerm } from './table.search';
import { TablePreferencesManager } from './table-preferences.manager';
import { ExportManager } from './export.manager';
import {
  GROUP_ROW_COLUMN, GROUP_HEADER_MARKER,
  GROUP_KEY_LAZY_LOADING, GROUP_KEY_LAZY_ERROR, GROUP_KEY_TOO_MANY,
  ROW_RAW_KEY, ROW_INDEX_KEY,
  ROW_GROUP_KEY, ROW_GROUP_COUNT, ROW_GROUP_PAGE, ROW_GROUP_PAGE_COUNT,
  LAZY_LOADING_VALUE, LAZY_ERROR_VALUE,
} from './table.constants';
import { OrganizerButtonWrapperComponent } from './organizer-button/organizer-button.component';
import { cloneSerializable, containsFunction, FullscreenManager, VisualCopyFeedbackConfig, VisualSnapshot, VisualSnapshotApplyResult, VisualSnapshotDraft, VisualSnapshotStorage } from '@oneteme/jquery-core';

/**
 * Cache interne du groupement, en trois niveaux indépendants pour qu'un changement de tri ne refasse que le nécessaire :
 * appartenance aux groupes (lignes, clé), ordre des groupes (`orderBy`/`orderDir`) et tri intra-groupe (`sortActive`/`sortDir`).
 */
interface GroupByCache<T> {
  rows: T[];
  key: string;
  groupColumn: TableColumnProvider<T> | undefined;
  lazyStatus: Map<string, 'idle' | 'loading' | 'loaded' | 'error'>;
  /** Index (dans `rows`) des lignes de chaque groupe, dans l'ordre d'origine. */
  members: Map<string, number[]>;
  order: string[] | null;
  orderBy: 'key' | 'count';
  orderDir: 'asc' | 'desc';
  /** Index triés d'un groupe, calculés au premier affichage : un groupe replié n'est jamais trié. */
  sorted: Map<string, number[]>;
  sortActive: string;
  sortDir: string;
  sortColumn: TableColumnProvider<T> | undefined;
}

interface TableSortState {
  active: string;
  direction: 'asc' | 'desc' | '';
}

/** Options de l'Organizer déduites de TableViewConfig. */
interface OrganizerViewOptions {
  enabled?: boolean;
  enableFieldRemoval?: boolean;
  enableFieldDragDrop?: boolean;
}

@Component({
  standalone: true,
  selector: 'jquery-table',
  imports: [ CommonModule, FormsModule, MatTableModule, MatButtonModule, MatDividerModule, MatPaginatorModule, MatSortModule, MatMenuModule, MatIconModule, MatSelectModule, SlicePanelComponent, OrganizerButtonWrapperComponent ],
  templateUrl: './table.component.html',
  styleUrls: ['./table.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    { provide: MatPaginatorIntl, useFactory: getFrenchPaginatorIntl },
    { provide: ORGANIZER_I18N, useFactory: provideOrganizerI18nFromJqt },
  ],
})
export class TableComponent<T = any> implements OnChanges, AfterContentInit, AfterViewInit, AfterViewChecked, OnDestroy {
  @HostBinding('class.visual-fullscreen') _isFullscreen = false;
  @Input() config?: TableProvider<T>;

  @Input() dataSource?: T[] | { data: T[] };
  @Input() data?: T[];
  @Input() displayedColumns?: string[];
  @Input() columnsConfig?: TableColumnProvider<T>[];

  /**
   * Mode HTML : active et configure le panneau View indépendamment du `[config]`.
   * Prend le dessus sur `config.view` si défini.
   * Exemple : `<jquery-table [view]="{ enabled: true }">`
   */
  @Input() view?: TableViewConfig;

  @Input() columnLabels?: Record<string, string>;
  @Input() isLoading = false;
  /**
   * À passer à `true` quand la requête relancée après `lazyColumnsRequested` échoue : les colonnes en attente affichent un bouton
   * « Réessayer ». Repasser à `false` au nouvel essai.
   */
  @Input() lazyError = false;
  @Input() copyFeedback: VisualCopyFeedbackConfig = {};

  /** Paramètre de contrôle pour réinitialiser barre de recherche. */
  @Input()
  set clearSearchInput(value: boolean | null | undefined) {
    if (value) {
      this.searchQuery = '';
      this.onSearchChange();
    }
  }

  @Output() readonly addRequested = new EventEmitter<void>();
  @Output() readonly columnAdded = new EventEmitter<TableColumnProvider<T>>();
  @Output() readonly columnRemoved = new EventEmitter<TableColumnProvider<T>>();
  @Output() readonly categorySelected = new EventEmitter<string>();
  @Output() readonly rowSelected = new EventEmitter<T>();

  /** Émis à chaque changement de tri (y compris le tri initial). */
  @Output() readonly sortChange    = new EventEmitter<TableSortState>();
  /** Émis à chaque changement de page ou de taille de page. */
  @Output() readonly pageChange    = new EventEmitter<{ pageIndex: number; pageSize: number }>();
  /** Émis à chaque changement de la recherche texte. */
  @Output() readonly searchChange  = new EventEmitter<string>();
  /** Émis quand le Group by change (clé de colonne, ou `null` si désactivé). */
  @Output() readonly groupByChange = new EventEmitter<string | null>();
  /** Émis quand la liste des colonnes visibles change (clés dans l’ordre d’affichage). */
  @Output() readonly columnsChange = new EventEmitter<string[]>();
  @Output() readonly visualCopied = new EventEmitter<VisualSnapshot>();
  /**
   * Clés de toutes les colonnes `lazy` demandées jusqu'ici (cumul), émises quand l'une d'elles est activée pour la première fois.
   * L'application relance sa requête complète en les incluant puis repasse les nouvelles `data`.
   */
  @Output() readonly lazyColumnsRequested = new EventEmitter<string[]>();

  @ViewChild(MatPaginator)
  set paginator(value: MatPaginator | undefined) {
    this._paginator = value;
    if (value) {
      this.attachPaginator();
      this._scheduleRender();
    }
  }
  get paginator(): MatPaginator | undefined { return this._paginator; }
  private _paginator?: MatPaginator;
  @ViewChild(MatSort) sort?: MatSort;
  @ViewChild('tableBodyScroll') tableBodyScrollRef?: ElementRef<HTMLElement>;
  @ViewChild('tableHeadViewport') tableHeadViewportRef?: ElementRef<HTMLElement>;
  @ViewChild('tableFrame') tableFrameRef?: ElementRef<HTMLElement>;
  @ViewChild('tableShell') tableShellRef?: ElementRef<HTMLElement>;
  @ViewChild(SlicePanelComponent) slicePanelRef?: SlicePanelComponent<T>;
  @ContentChildren(JqtCellDefDirective) _cellDefs!: QueryList<JqtCellDefDirective>;
  /** Map clé→TemplateRef pré-calculée depuis _cellDefs. Mise à jour dans ngAfterContentInit et sur _cellDefs.changes. */
  private _cellDefMap = new Map<string, TemplateRef<{ $implicit: any; index: number; value: any }>>();

  renderedColumns: string[] = [];
  tableDataSource = new MatTableDataSource<any>([]);
  /** Source vide de la table d'en-tête : elle ne rend que la ligne d'en-tête. */
  readonly _headerDataSource: any[] = [];

  /** Constante exposée au template pour le matColumnDef de la ligne de groupe. */
  readonly _GROUP_ROW_COLUMN = GROUP_ROW_COLUMN;
  /** Clés d'accès aux propriétés des lignes projetées — exposées pour le template. */
  readonly _ROW_RAW_KEY = ROW_RAW_KEY;
  readonly _ROW_INDEX_KEY = ROW_INDEX_KEY;
  readonly _ROW_GROUP_KEY = ROW_GROUP_KEY;
  readonly _ROW_GROUP_COUNT = ROW_GROUP_COUNT;
  readonly _ROW_GROUP_PAGE = ROW_GROUP_PAGE;
  readonly _ROW_GROUP_PAGE_COUNT = ROW_GROUP_PAGE_COUNT;

  /** Facade View : état et actions centralisés (Champs / Group by / Slice by) */
  readonly _organizer = new OrganizerFacade<TableColumnProvider<T>>();

  /**
   * Snapshot stable synchronisé depuis _organizer.fields.activeFields dans refreshViewModel().
   * Propriété (non getter) pour qu'Angular puisse la suivre sans NG0100.
   */
  activeFields: TableColumnProvider<T>[] = [];

  activeSliceFilter: (row: T) => boolean = () => true;

  // Propriétés stables pour les bindings du template (contre erreur NG0100)
  _sliceConfigs: any[] = [];
  _sliceColumns: TableColumnProvider<T>[] = [];
  _sliceData: T[] = [];
  _sliceShowToggle = true;
  /** Snapshot stable de la visibilité du panneau slice — jamais calculé depuis @ViewChild */
  _showSlicePanel = false;
  /** Snapshot stable de l'état collapsed du panneau slice, mis à jour via (collapsedChange) */
  _slicePanelCollapsed = false;
  private _initialSlicePanelCollapsedApplied = false;

  // Délégués vers _view (conservés pour compatibilité template sans refactoring HTML)
  get _staticSlicesForMenu(): Array<{ key: string; title: string; icon?: string; iconFontSet?: OrganizerIconFontSet; iconSvg?: string }> { return this._organizer.staticSlicesForMenu; }
  get _activeDynamicSliceColumns(): TableColumnProvider<T>[] { return this._organizer.sliceBy.activeDynamicFields; }
  get _availableColumnsForDynamicSlice(): TableColumnProvider<T>[] { return this._organizer.sliceBy.availableForDynamic; }
  get _allDynamicSliceColumns(): TableColumnProvider<T>[] { return this._organizer.sliceBy.allDynamicFields; }
  get _activeSliceByLabel(): string { return this._organizer.sliceBy.activeLabel; }
  _sliceByMenuItems: Array<{ isStatic: boolean; key: string; title: string; icon?: string; iconFontSet?: OrganizerIconFontSet; iconSvg?: string; col?: TableColumnProvider<T> }> = [];

  searchQuery = '';
  get activeGroupByKey(): string | null { return this._organizer.groupBy.activeKey; }
  _matSortActive = '';
  _matSortDirection: 'asc' | 'desc' | '' = '';
  private _activeSort: TableSortState = { active: '', direction: '' };
  private _sortSubscribed: MatSort | null = null;
  private _destroy$ = new Subject<void>();
  private _totalFilteredCount = 0;
  private _searchBaseCount = 0;
  private _searchTermsCache: { query: string; columns: Map<string, TableColumnProvider<T>>; terms: SearchTerm[] } | null = null;
  private _pendingLazySignature = '';
  private _pendingLazyColumns: string[] = [];
  private _highlightFrame: number | null = null;
  private _highlightedQuery = '';
  private _highlightRanges: Range[] = [];
  private _bodyMutationObserver: MutationObserver | null = null;

  /** Gestionnaire du mode Group By (état collapsed, pagination, tri des groupes). */
  readonly _groupBy = new GroupByManager(
    () => { this._projectCurrentPage(); this._cdr.markForCheck(); },
    () => this.refreshViewModel(),
  );

  /** Délégués vers GroupByManager pour la compatibilité des templates. */
  get groupPageSize(): number { return this._groupBy.groupPageSize; }
  set groupPageSize(v: number) { this._groupBy.groupPageSize = v; }
  get groupSortOrder(): 'asc' | 'desc' { return this._groupBy.groupSortOrder; }
  set groupSortOrder(v: 'asc' | 'desc') { this._groupBy.groupSortOrder = v; }
  get groupSortBy(): 'key' | 'count' { return this._groupBy.groupSortBy; }
  set groupSortBy(v: 'key' | 'count') { this._groupBy.groupSortBy = v; }

  /**
   * Statut des colonnes `lazy` déjà demandées (absente = pas encore demandée).
   * `loading` dure jusqu'à la réception de nouvelles `data` ; la référence change à chaque mise à jour (panneau de slices).
   */
  _lazyColumnStatus = new Map<string, 'idle' | 'loading' | 'loaded' | 'error'>();
  private _lazyFlushQueued = false;
  /** Lignes retournées par `config.lazyLoader` : elles remplacent `data` jusqu'au prochain `data`. */
  private _loaderRows: T[] | null = null;
  private _loaderSub?: Subscription;
  private _lazyWarned = false;
  private _initialLazySeeded = false;
  /** Colonnes de la dernière config résolue : évite de reconstruire le tableau (et d'agiter le panneau de slices) à chaque rafraîchissement. */
  private _columnsSource?: TableColumnProvider<T>[];
  private _columnsNormalized?: TableColumnProvider<T>[];
  private readonly _optionalLazyColumns = new WeakMap<object, TableColumnProvider<T>>();
  private _cdr = inject(ChangeDetectorRef);
  private _el = inject(ElementRef<HTMLElement>);
  private _ngZone = inject(NgZone);
  private _paginatorIntl = inject(MatPaginatorIntl);
  private _i18nRaw = inject(JQT_I18N, { optional: true });
  private _sanitizer = inject(DomSanitizer);
  private readonly _svgHtmlCache = new Map<string, SafeHtml>();
  private _tableShellResizeObserver?: ResizeObserver;
  /** Largeur utile du corps défilant, sans la gouttière de la barre de défilement verticale. */
  private _tableViewportWidth: number | null = null;
  private _percentWidthsCache?: {
    viewport: number;
    columns: TableColumnProvider<T>[];
    frozen: Record<string, number>;
    map: Map<string, TableColumnProvider<T>>;
    widths: Map<string, number>;
  };
  private _tableOverflowObserver?: ResizeObserver;
  private _unbindHeaderScroll?: () => void;
  /** Vrai quand le tableau déborde de son conteneur (défilement) : le bouton d'épinglage n'est alors proposé. */
  private _isScrollable = false;
  private readonly _fullItemsPerPageLabel = this._paginatorIntl.itemsPerPageLabel;
  copyFeedbackMessage = '';
  private _copyFeedbackTimer?: number;

  /** Labels de l’interface. Fusionnés depuis JQT_I18N_DEFAULTS et le token JQT_I18N injecté. */
  readonly i18n: JqtI18n = this._i18nRaw
    ? { ...JQT_I18N_DEFAULTS, ...this._i18nRaw }
    : { ...JQT_I18N_DEFAULTS };

  isGroupHeader = (_: number, row: any): boolean => row[GROUP_HEADER_MARKER] === true;

  /** Retourne true si la ligne de groupe est une ligne normale (ni lazy, ni too-many). */
  isNormalGroupRow(row: any): boolean {
    const key = row[ROW_GROUP_KEY];
    return key !== GROUP_KEY_LAZY_LOADING && key !== GROUP_KEY_LAZY_ERROR && key !== GROUP_KEY_TOO_MANY;
  }
  isGroupRowLoading(row: any): boolean { return row[ROW_GROUP_KEY] === GROUP_KEY_LAZY_LOADING; }
  isGroupRowError(row: any): boolean { return row[ROW_GROUP_KEY] === GROUP_KEY_LAZY_ERROR; }
  isGroupRowTooMany(row: any): boolean { return row[ROW_GROUP_KEY] === GROUP_KEY_TOO_MANY; }

  retryGroupByColumn(event?: Event): void {
    event?.stopPropagation();
    this.retryLazyColumns();
  }

  /** Gère le clic sur une ligne d'en-tête de groupe (no-op pour les états spéciaux). */
  onGroupHeaderClick(row: any): void {
    if (!this.isNormalGroupRow(row)) return;
    this.toggleGroupCollapse(row[ROW_GROUP_KEY]);
  }

  /** Gestionnaire export CSV. */
  private readonly _export = new ExportManager<T>(
    () => this._allFilteredRows,
    () => this.activeFields,
    () => this.resolvedConfig.export,
    (col, row, idx) => this._resolveExportValue(col, row, idx),
  );

  // ── Lifecycle

  pageSize = 5;
  pageSizeOptions: number[] = [5, 10, 20];
  pageSizeOptionsGroupBy: number[] = [5, 10, 20];
  /** Taille de page choisie par l'utilisateur ou restaurée des préférences ; prioritaire sur la config tant que le paginator est absent (mode Group by). */
  private _userPageSize: number | null = null;

  draggedColumnKey: string | null = null;
  dragOverColumnKey: string | null = null;
  /** Colonne en cours de redimensionnement et sa largeur courante (px), pour le retour visuel. */
  resizingKey: string | null = null;
  resizingWidth = 0;

  // ── Mode édition (Préférences)
  /** Vrai quand le mode édition est actif (resize + drag colonnes, interactions désactivées). */
  _editMode = false;
  /** Largeurs de colonnes personnalisées par l'utilisateur (clé → px). */
  _columnWidths: Record<string, number> = {};
  /** Clés des colonnes épinglées à gauche, dans l'ordre d'épinglage (= ordre d'affichage, en tête du tableau). */
  _pinnedColumnKeys: string[] = [];
  /** Position de chaque colonne épinglée parmi les colonnes non épinglées au moment de l'épinglage, pour la remettre à sa place au désépinglage. */
  private _pinnedOriginalIndexes = new Map<string, number>();
  /** Dernières valeurs écrites sur le cadre (décalages d'épinglage), pour ne toucher au DOM qu'en cas de changement. */
  private _pinLayoutSignature = '';
  private _lastScrollX = -1;
  /** Message de feedback après save/clear. `null` = pas de message. */
  _preferencesMessage: string | null = null;
  /** Vrai si une configuration est sauvegardée pour ce tableau. */
  _hasSavedConfig = false;
  private _preferencesManager: TablePreferencesManager | null = null;
  /** true une fois que le group-by par défaut a été initialisé (évite de reconfigurer GroupByManager à chaque changement de données). */
  private _defaultGroupByApplied = false;
  private _resizeState: { key: string; startX: number; startWidth: number; stop: (cancel: boolean) => void } | null = null;
  /** État du tableau à l'entrée en mode édition, pour « Annuler ». */
  private _editSnapshot: {
    fields: TableColumnProvider<T>[];
    widths: Record<string, number>;
    pinned: string[];
    pinnedIndexes: Map<string, number>;
  } | null = null;
  /** Dynamic slice keys à restaurer après ngAfterViewInit (slicePanelRef pas encore dispo). */
  private _pendingDynamicSliceKeys: string[] | null = null;
  /** Filtres de slice à restaurer après ngAfterViewInit (slicePanelRef pas encore dispo). */
  private _pendingSliceFilters: Record<string, string[]> | null = null;

  private resolvedConfig: TableProvider<T> = { columns: [] };
  private _columnMap: Map<string, TableColumnProvider<T>> = new Map();
  private _resolvedData: T[] = [];
  private _preservePageIndex: number | null = null;
  private _lastConfigClearSearchInput: string | number | boolean | null | undefined;
  private _initialSearchQueryApplied = false;
  private _lastInitialSearchQuery: string | undefined;

  // Seuil au-delà duquel le rendu groupé est bloqué pour protéger le navigateur
  private static readonly MAX_GROUP_COUNT = 500;

  // ── Optimisation performance
  private _allFilteredRows: T[] = [];
  private _paginatorSubscribed: MatPaginator | null = null;

  /** Cache groupBy — invalidé dès que rows/key/tri changent. */
  private _groupCache: GroupByCache<T> | null = null;
  private _pendingRender: ReturnType<typeof setTimeout> | null = null;
  private readonly _deferredTimers = new Set<ReturnType<typeof setTimeout>>();
  private _headerMeasureFrame: number | null = null;
  private _destroyed = false;

  private _staticSliceHiddenKeys = new Set<string>();
  private _configHiddenKeys = new Set<string>();


  /** Clés des colonnes visibles du dernier émission columnsChange (pour éviter les émissions dupliquement). */
  private _prevColumnKeys: string[] = [];

  private emitColumnsChangeIfNeeded(): void {
    const nextKeys = [...this.renderedColumns];
    if (nextKeys.length === this._prevColumnKeys.length
      && nextKeys.every((key, index) => key === this._prevColumnKeys[index])) return;
    this._prevColumnKeys = nextKeys;
    this.columnsChange.emit(nextKeys);
  }

  ngOnChanges(changes: SimpleChanges): void {
    this._groupCache = null; // des lignes ont pu être modifiées sur place
    const dataChanged = !!(changes['data'] || changes['dataSource']);
    if (dataChanged) this._onNewData();
    if (changes['lazyError']) this._applyLazyError();
    this.refreshViewModel();
    if (changes['config']) {
      this.applyConfigSearchReset();
      this.applyInitialSearchQuery(changes['config'].firstChange);
      this._invalidateOrganizerConfig(); // les colonnes ont pu changer
    }
    if (dataChanged && this._resolvedData.length && this._hasPendingLazyColumns()) this._runLazyLoader();
  }

  ngAfterContentInit(): void {
    this._rebuildCellDefMap();
    this._cellDefs.changes.pipe(takeUntil(this._destroy$)).subscribe(() => {
      this._rebuildCellDefMap();
      this._cdr.markForCheck();
    });
  }

  ngAfterViewInit(): void {
    this.attachPaginator();
    this.attachSort();
    this._measureHeaderHeight();
    this._observeTableShellWidth();
    this._observeTableOverflow();
    this._applyPendingDynamicSliceKeys();
  }

  private _observeTableOverflow(): void {
    const scroller = this.tableBodyScrollRef?.nativeElement;
    if (!scroller) return;
    this._bindHeaderScrollSync(scroller);
    this._observeBodyForHighlight(scroller);
    if (typeof ResizeObserver === 'undefined') return;

    this._tableOverflowObserver = new ResizeObserver(() => {
      this._syncHeaderLayout();
      this._updateScrollable();
    });
    this._tableOverflowObserver.observe(scroller);
    const table = scroller.querySelector('table');
    if (table) this._tableOverflowObserver.observe(table);
  }

  ngAfterViewChecked(): void {
    this._syncPinLayout();
    if (this.searchQuery !== this._highlightedQuery) {
      this._highlightedQuery = this.searchQuery;
      this._scheduleHighlight();
    }
  }

  /**
   * L'en-tête vit hors du scroll : il suit le défilement horizontal du body par une `transform` posée dans le handler
   * de scroll (même frame, sans layout), les colonnes épinglées de l'en-tête compensant ce décalage.
   */
  private _bindHeaderScrollSync(scroller: HTMLElement): void {
    const head = this.tableHeadViewportRef?.nativeElement;
    if (!head) return;
    this._ngZone.runOutsideAngular(() => {
      const onScroll = () => this._syncScrollState();
      // Un focus clavier sur un en-tête hors champ fait défiler ce viewport : le décalage est reporté sur le body.
      const onHeadScroll = () => {
        const delta = head.scrollLeft;
        if (delta === 0) return;
        head.scrollLeft = 0;
        scroller.scrollLeft += delta;
      };
      scroller.addEventListener('scroll', onScroll, { passive: true });
      head.addEventListener('scroll', onHeadScroll, { passive: true });
      this._unbindHeaderScroll = () => {
        scroller.removeEventListener('scroll', onScroll);
        head.removeEventListener('scroll', onHeadScroll);
      };
    });
  }

  /** Reporte le défilement horizontal du body sur l'en-tête et met à jour les ombres d'indication de défilement. */
  private _syncScrollState(): void {
    const scroller = this.tableBodyScrollRef?.nativeElement;
    const head = this.tableHeadViewportRef?.nativeElement;
    if (!scroller || !head) return;
    const x = scroller.scrollLeft;
    if (x !== this._lastScrollX) {
      this._lastScrollX = x;
      head.style.setProperty('--jqt-scroll-x', `${x}px`);
    }
    const frame = this.tableFrameRef?.nativeElement;
    if (!frame) return;
    frame.classList.toggle('has-scroll-left', x > 1);
    frame.classList.toggle('has-scroll-right', scroller.scrollWidth - scroller.clientWidth - x > 1);
  }

  /** Réserve à l'en-tête la largeur de la scrollbar verticale du body pour que les colonnes restent alignées. */
  private _syncHeaderLayout(): void {
    const scroller = this.tableBodyScrollRef?.nativeElement;
    const frame = this.tableFrameRef?.nativeElement;
    if (!scroller || !frame) return;
    frame.style.setProperty('--jqt-scrollbar-width', `${Math.max(0, scroller.offsetWidth - scroller.clientWidth)}px`);
    frame.style.setProperty('--jqt-hscrollbar-height', `${Math.max(0, scroller.offsetHeight - scroller.clientHeight)}px`);
    this._syncScrollState();
    this._syncPinLayout();
  }

  /**
   * Mesure les colonnes épinglées (en-tête et body partagent les mêmes largeurs) et publie sur le cadre le décalage
   * `left` de chacune (`--jqt-pin-<rang>`) ainsi que leur largeur cumulée (`--jqt-pin-total`).
   */
  private _syncPinLayout(): void {
    const frame = this.tableFrameRef?.nativeElement;
    const head = this.tableHeadViewportRef?.nativeElement;
    if (!frame || !head) return;
    const widths = this._pinnedColumnKeys.length
      ? Array.from(head.querySelectorAll<HTMLElement>('th.col-pinned'), th => th.getBoundingClientRect().width)
      : [];
    const signature = widths.map(w => w.toFixed(2)).join('|');
    if (signature === this._pinLayoutSignature) return;
    const previousCount = this._pinLayoutSignature ? this._pinLayoutSignature.split('|').length : 0;
    this._pinLayoutSignature = signature;
    let left = 0;
    widths.forEach((width, index) => {
      frame.style.setProperty(`--jqt-pin-${index}`, `${left}px`);
      left += width;
    });
    for (let index = widths.length; index < previousCount; index++) frame.style.removeProperty(`--jqt-pin-${index}`);
    frame.style.setProperty('--jqt-pin-total', `${left}px`);
  }

  private _updateScrollable(): void {
    const scroller = this.tableBodyScrollRef?.nativeElement;
    const scrollable = !!scroller && scroller.scrollWidth > scroller.clientWidth;
    if (scrollable === this._isScrollable) return;
    this._ngZone.run(() => {
      this._isScrollable = scrollable;
      this._cdr.markForCheck();
    });
  }

  private _observeTableShellWidth(): void {
    const tableShell = this.tableShellRef?.nativeElement;
    const scroller = this.tableBodyScrollRef?.nativeElement;
    if (!tableShell || !scroller || typeof ResizeObserver === 'undefined') return;

    this._tableShellResizeObserver = new ResizeObserver(() => {
      const viewportWidth = scroller.clientWidth;
      const compact = tableShell.clientWidth < 660;
      const label = compact ? 'Par page :' : this._fullItemsPerPageLabel;
      const labelChanged = this._paginatorIntl.itemsPerPageLabel !== label;
      if (!labelChanged && this._tableViewportWidth === viewportWidth) return;
      this._tableViewportWidth = viewportWidth;

      this._ngZone.run(() => {
        if (labelChanged) {
          this._paginatorIntl.itemsPerPageLabel = label;
          this._paginatorIntl.changes.next();
        }
        this._cdr.markForCheck();
      });
    });
    this._tableShellResizeObserver.observe(tableShell);
    this._tableShellResizeObserver.observe(scroller);
  }

  private _applyPendingDynamicSliceKeys(): void {
    const hasPendingDynamic = !!this._pendingDynamicSliceKeys;
    const hasPendingFilters = !!this._pendingSliceFilters;
    if (!hasPendingDynamic && !hasPendingFilters) return;

    const allCols = this.resolvedConfig.columns ?? [];
    const keys = hasPendingDynamic ? [...this._pendingDynamicSliceKeys!] : [];
    const filters = this._pendingSliceFilters ? { ...this._pendingSliceFilters } : null;
    this._pendingDynamicSliceKeys = null;
    this._pendingSliceFilters = null;

    this._scheduleDeferred(() => {
      if (this._resolvedData.length === 0) {
        if (filters) this._pendingSliceFilters = filters;
        if (keys.length > 0) this._pendingDynamicSliceKeys = [...keys];
        return;
      }
      keys.forEach(key => {
        const col = allCols.find(c => c.key === key);
        if (col) this.addDynamicSlice(col);
      });
      if (filters && this.slicePanelRef) {
        this.slicePanelRef.restoreFilters(filters);
      }
      this._cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this._destroyed = true;
    this._tableShellResizeObserver?.disconnect();
    this._tableOverflowObserver?.disconnect();
    this._unbindHeaderScroll?.();
    this._bodyMutationObserver?.disconnect();
    if (this._highlightFrame !== null) cancelAnimationFrame(this._highlightFrame);
    this._clearHighlight();
    if (this._copyFeedbackTimer !== undefined) window.clearTimeout(this._copyFeedbackTimer);
    if (this._pendingRender !== null) {
      clearTimeout(this._pendingRender);
    }
    if (this._preferencesMessageTimer !== null) {
      clearTimeout(this._preferencesMessageTimer);
    }
    this._deferredTimers.forEach(timer => clearTimeout(timer));
    this._deferredTimers.clear();
    if (this._headerMeasureFrame !== null) cancelAnimationFrame(this._headerMeasureFrame);
    // Nettoie un éventuel resize en cours (listeners window)
    this._resizeState?.stop(false);
    this._resizeState = null;
    this._destroy$.next();
    this._destroy$.complete();
    this._organizer.destroy();
  }

  private _measureHeaderHeight(): void {
    const measure = () => {
      if (this._destroyed) return;
      const headerRow = this._el.nativeElement.querySelector('tr.mat-mdc-header-row') as HTMLElement;
      if (headerRow) {
        const h = headerRow.getBoundingClientRect().height;
        if (h > 0) {
          this._el.nativeElement.style.setProperty('--actual-header-height', h + 'px');
          return;
        }
      }
      // Header pas encore rendu (ex: lazy Angular Material), on réessaie après le prochain frame
      this._scheduleHeaderMeasure(measure);
    };
    this._scheduleHeaderMeasure(measure);
  }

  private _scheduleHeaderMeasure(measure: () => void): void {
    this._ngZone.runOutsideAngular(() => {
      this._headerMeasureFrame = requestAnimationFrame(() => {
        this._headerMeasureFrame = null;
        measure();
      });
    });
  }

  private _scheduleDeferred(callback: () => void): void {
    const timer = setTimeout(() => {
      this._deferredTimers.delete(timer);
      if (!this._destroyed) callback();
    }, 0);
    this._deferredTimers.add(timer);
  }

  private _organizerConfigCache: OrganizerConfig | null = null;
  private _invalidateOrganizerConfig(): void { this._organizerConfigCache = null; }
  get organizerConfig(): OrganizerConfig {
    if (this._organizerConfigCache) return this._organizerConfigCache;
    const allCols = [...this._organizer.menuBaseFields, ...this._organizer.menuOptionalFields];
    const organizerOptions = this.resolvedConfig.organizer;
    this._organizerConfigCache = {
      fields: this._organizer.showFields ? allCols.map(c => ({
        id: c.key,
        label: this.colLabel(c),
        icon: c.icon,
        iconFontSet: c.iconFontSet,
        iconSvg: c.iconSvg,
        state: 'ready' as const,
      })) : undefined,
      groups: this._organizer.showGroupBySection ? this._organizer.groupByFields.map(c => ({
        id: c.key,
        label: this.colLabel(c),
        icon: c.icon,
        iconFontSet: c.iconFontSet,
        iconSvg: c.iconSvg,
      })) : undefined,
      slices: this._organizer.showSliceBySection ? this._sliceByMenuItems.map(item => ({
        id: item.key,
        label: item.title,
        icon: item.icon,
        iconFontSet: item.iconFontSet,
        iconSvg: item.iconSvg,
      })) : undefined,
      buttonLabel: organizerOptions?.buttonLabel,
      buttonIcon: organizerOptions?.buttonIcon,
      showButtonIcon: organizerOptions?.showButtonIcon,
      showExport: this.showExportButton,
      onExport: () => this.onExport(),
      showPreferences: this.showPreferencesMenu,
      hasSavedPreferences: this.hasSavedPreferences,
      onPreferencesEdit: () => this.enterEditMode(),
      onPreferencesSave: () => this.savePreferences(),
      onPreferencesClear: () => this.clearPreferences(),
      showActions: this.resolvedConfig.showActions === true,
      onCopyVisual: this.resolvedConfig.onCopyVisual ?? (() => this.copyVisualSnapshot()),
      onToggleFullscreen: this.resolvedConfig.onToggleFullscreen ?? (this.fullscreenSupported ? () => this.toggleFullscreen() : undefined),
      isFullscreen: this._isFullscreen,
    };
    return this._organizerConfigCache;
  }

  get organizerHideMenuValues(): boolean {
    return this.resolvedConfig.organizer?.hideMenuValues === true;
  }

  get organizerState(): OrganizerState {
    const menuKeys = new Set([...this._organizer.menuBaseFields, ...this._organizer.menuOptionalFields].map(c => c.key));
    return {
      visibleFields: this.visibleColumns.map(c => c.key).filter(key => menuKeys.has(key)),
      selectedGroupBy: this.activeGroupByKey ?? undefined,
      selectedSlices: this._sliceByMenuItems
        .filter(i => this.isSliceMenuItemActive(i))
        .map(i => i.key),
    };
  }

  onOrganizerViewChange(event: OrganizerButtonEvent): void {
    if (event.type === 'fieldToggled') {
      const allCols = [...this._organizer.menuBaseFields, ...this._organizer.menuOptionalFields];
      const newVisible = new Set(event.state.visibleFields ?? []);
      for (const col of allCols) {
        const isNowVisible = newVisible.has(col.key);
        if (this.isColumnVisible(col.key) !== isNowVisible) {
          this.onColumnVisibilityChange(col, isNowVisible);
        }
      }
    } else if (event.type === 'groupBySelected') {
      const newKey = event.state.selectedGroupBy ?? null;
      this.onGroupByChange(newKey === this.activeGroupByKey ? null : newKey);
    } else if (event.type === 'sliceSelected') {
      const prevSlices = new Set(this.organizerState.selectedSlices ?? []);
      const nextSlices = new Set(event.state.selectedSlices ?? []);
      const clickedId = [...prevSlices].find(id => !nextSlices.has(id))
        ?? [...nextSlices].find(id => !prevSlices.has(id));
      if (clickedId) {
        const item = this._sliceByMenuItems.find(i => i.key === clickedId);
        if (item) this.onSliceMenuItemClick(item);
      }
    }
    this._cdr.markForCheck();
  }

  get title(): string {
    return this.resolvedConfig.title ?? '';
  }

  get showTitle(): boolean {
    return !!this.resolvedConfig.title;
  }

  get visibleColumns(): TableColumnProvider<T>[] {
    return this.activeFields;
  }

  get showSearchBar(): boolean { return this.resolvedConfig.search?.enabled === true; }
  get showViewButton(): boolean { return this._organizer.enabled || this.showExportButton || this.showPreferencesMenu; }
  get showOrganizerButton(): boolean { return this._organizer.enabled || this.showExportButton || this.showPreferencesMenu; }
  get showSliceExpandBtn(): boolean { return this._showSlicePanel && this._slicePanelCollapsed && this._sliceShowToggle; }
  get showExportButton(): boolean {
    return this.resolvedConfig.export?.enabled === true;
  }
  get showPreferencesMenu(): boolean {
    return this.resolvedConfig.preferences?.enabled === true;
  }

  get isDefaultGroupByActive(): boolean {
    if (!this.activeGroupByKey) return false;
    return this.activeGroupByKey === this.resolvedConfig.defaultGroupBy;
  }

  get hasSavedPreferences(): boolean { return this._hasSavedConfig; }

  get showToolbar(): boolean { return this.showSearchBar || this.showViewButton || this.showSliceExpandBtn; }
  get fullscreenSupported(): boolean { return FullscreenManager.isSupported(this._el.nativeElement); }

  async toggleFullscreen(): Promise<void> {
    try {
      await FullscreenManager.toggle(this._el.nativeElement);
    } catch {
      this._isFullscreen = false;
    }
    this._invalidateOrganizerConfig();
    this._cdr.markForCheck();
  }

  /** Crée un snapshot autonome et le place dans le stockage partagé. */
  copyVisualSnapshot(label?: string): VisualSnapshot | null {
    const snapshotLabel = label ?? (this.title || 'Tableau');
    if (!snapshotLabel?.trim()) return null;
    const snapshot = new VisualSnapshotStorage().create(this.createVisualSnapshot(snapshotLabel.trim()));
    this.visualCopied.emit(snapshot);
    this.showCopyFeedback();
    return snapshot;
  }

  private showCopyFeedback(): void {
    if (this.copyFeedback.enabled === false) return;
    this.copyFeedbackMessage = this.copyFeedback.message || 'Copié';
    if (this._copyFeedbackTimer !== undefined) window.clearTimeout(this._copyFeedbackTimer);
    this._copyFeedbackTimer = window.setTimeout(() => this.copyFeedbackMessage = '', this.copyFeedback.durationMs ?? 2200);
  }

  @HostListener('keydown.escape')
  onEscape(): void {
    // Un resize ou un drag en cours gère lui-même Échap (annulation du geste seul)
    if (!this._editMode || this._resizeState || this.draggedColumnKey) return;
    this.cancelEditMode();
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    this._isFullscreen = FullscreenManager.isActive(this._el.nativeElement);
    this._invalidateOrganizerConfig();
    this._cdr.markForCheck();
  }

  expandSlicePanel(): void {
    this.slicePanelRef?.togglePanel();
  }
  get showFields(): boolean { return this._organizer.showFields; }
  get showGroupBySection(): boolean { return this._organizer.showGroupBySection; }

  get filteredRowCount(): number {
    return this.activeGroupByKey ? this._totalFilteredCount : this._allFilteredRows.length;
  }

  get activeGroupByLabel(): string { return this._organizer.activeGroupByLabel; }

  get totalColumnCount(): number { return this._organizer.totalFieldCount; }

  get activeSliceByLabel(): string { return this._organizer.sliceBy.activeLabel; }

  get activeDynamicSliceColumns(): TableColumnProvider<T>[] { return this._organizer.sliceBy.activeDynamicFields; }

  removeDynamicSliceByKey(key: string): void {
    this.slicePanelRef?.removeDynamicSliceByKey(key);
  }

  get groupByColumns(): TableColumnProvider<T>[] { return this._organizer.groupByFields; }

  colLabel(col: { key: string; header?: string }): string { return this._organizer.fieldLabel(col); }

  /** Traduit les options de la vue table vers celles de l'Organizer. */
  private _organizerViewConfig(): OrganizerViewOptions | undefined {
    const view = this.resolvedConfig.view;
    if (!view) return undefined;
    return {
      enabled: view.enabled,
      enableFieldRemoval: view.enableColumnRemoval,
      enableFieldDragDrop: view.enableColumnDragDrop,
    };
  }

  /** Ne change la référence que si le contenu change : le panneau recalcule tout à chaque nouvelle référence. */
  private _setSliceConfigs(next: SliceConfig<T>[]): void {
    const same = next.length === this._sliceConfigs.length && next.every((slice, i) => slice === this._sliceConfigs[i]);
    if (!same) this._sliceConfigs = next;
  }

  onSearchChange(): void {
    this._runSearch();
    this.searchChange.emit(this.searchQuery);
  }

  private _runSearch(): void {
    this._preservePageIndex = 0;
    this._scheduleRender();
    this.paginator?.firstPage();
  }

  private setGroupByAndEmit(key: string | null): void {
    const previousKey = this._organizer.groupBy.activeKey ?? null;
    this._organizer.setGroupBy(key);
    const nextKey = this._organizer.groupBy.activeKey ?? null;
    if (previousKey !== nextKey) this.groupByChange.emit(nextKey);
  }

  onGroupByChange(key: string | null): void {
    this.setGroupByAndEmit(key);
    this._groupBy.setDefaultCollapsed(key !== null);
    this._groupBy.reset();
    this._groupBy.groupPageSize = this.resolveDefaultGroupPageSize();
    this.refreshViewModel();
    this.paginator?.firstPage();
    if (!key) {
      this._ngZone.runOutsideAngular(() => this._scheduleDeferred(() => {
        this.tableBodyScrollRef?.nativeElement.scrollTo({ top: 0, behavior: 'smooth' });
      }));
    }
  }

  onGroupPageSizeChange(size: number | string): void {
    this._groupBy.onGroupPageSizeChange(Number(size));
  }

  onGroupSortToggle(dir: 'asc' | 'desc'): void {
    this._groupBy.onGroupSortToggle(dir, this._scrollToGroupSortKey);
  }

  onGroupSortByChange(by: 'key' | 'count'): void {
    this._groupBy.onGroupSortByChange(by, this._scrollToGroupSortKey);
  }

  private readonly _scrollToGroupSortKey = (key: string): void => {
    this._ngZone.runOutsideAngular(() => this._scheduleDeferred(() => this.scrollToGroupHeader(key)));
  };

  getLazyColumnStatus(key: string): 'idle' | 'loading' | 'loaded' | 'error' {
    return this._lazyColumnStatus.get(key) ?? 'idle';
  }

  getLazyRenderType(rowValue: any): 'loading' | 'error' | 'value' {
    if (rowValue === LAZY_LOADING_VALUE) return 'loading';
    if (rowValue === LAZY_ERROR_VALUE) return 'error';
    return 'value';
  }

  /** Relance la demande des colonnes en erreur : le chargeur est rappelé, ou l'application refait sa requête complète. */
  retryLazyColumns(): void {
    const failed = [...this._lazyColumnStatus].filter(([, status]) => status === 'error').map(([key]) => key);
    if (!failed.length) return;
    this._setLazyStatus(failed, 'loading');
    this.lazyColumnsRequested.emit([...this._lazyColumnStatus.keys()]);
    this._runLazyLoader();
    this._scheduleRender();
  }

  /** Colonnes lazy dont la valeur est nécessaire : affichées, Group by, Slice by dynamique ou slice statique visible. */
  private _usedLazyColumns(): TableColumnProvider<T>[] {
    const used = new Map<string, TableColumnProvider<T>>();
    const add = (column?: TableColumnProvider<T>) => { if (column?.lazy) used.set(column.key, column); };
    this.activeFields.forEach(add);
    this._organizer.sliceBy.activeDynamicFields.forEach(add);
    this._computeSliceConfigs().forEach(slice => { if (slice.columnKey) add(this._columnMap.get(slice.columnKey)); });
    const groupKey = this.activeGroupByKey;
    if (groupKey) add(this._columnMap.get(groupKey));
    return [...used.values()];
  }

  /**
   * Quel que soit le chemin d'activation (Organizer, Group by, Slice by, préférences...), les colonnes lazy utilisées et pas encore
   * demandées sont réclamées en un seul événement. Hors cycle de détection, et seulement une fois des lignes affichées :
   * la première réponse de l'application ne doit pas être prise pour celle qui contient les colonnes.
   */
  private _requestLazyColumns(): void {
    if (this._lazyFlushQueued) return;
    this._lazyFlushQueued = true;
    queueMicrotask(() => {
      this._lazyFlushQueued = false;
      if (this._destroyed || !this._resolvedData.length) return;
      this._seedInitialLazyColumns();
      const idle = this._usedLazyColumns().filter(c => !this._lazyColumnStatus.has(c.key));
      if (!idle.length) return;
      this._warnIfNoLazySource(idle);
      this._setLazyStatus(idle.map(c => c.key), 'loading');
      this.lazyColumnsRequested.emit([...this._lazyColumnStatus.keys()]);
      this._runLazyLoader();
      this._scheduleRender();
      this._cdr.markForCheck();
    });
  }

  /**
   * Colonnes lazy déjà présentes dans le premier `data` (`config.initialLazyColumns`) : prêtes d'emblée, sans nouvelle requête.
   * Une seule fois, et seulement si le tableau les utilise ; une colonne utilisée mais non déclarée reste demandée normalement.
   */
  private _seedInitialLazyColumns(): void {
    if (this._initialLazySeeded) return;
    this._initialLazySeeded = true;
    const initial = new Set(this.resolvedConfig.initialLazyColumns ?? []);
    if (!initial.size) return;
    const keys = this._usedLazyColumns().map(c => c.key).filter(key => initial.has(key) && !this._lazyColumnStatus.has(key));
    if (keys.length) this._setLazyStatus(keys, 'loaded');
  }

  /** Appelle `config.lazyLoader` avec toutes les colonnes lazy demandées ; sa réponse remplace `data`. */
  private _runLazyLoader(): void {
    const loader = this.resolvedConfig.lazyLoader;
    if (!loader) return;
    this._loaderSub?.unsubscribe();
    const columns = [...this._lazyColumnStatus.keys()];
    this._loaderSub = defer(() => loader(columns)).pipe(take(1), takeUntil(this._destroy$)).subscribe({
      next: rows => {
        this._loaderRows = rows;
        this._settleLazyColumns();
        this.refreshViewModel();
        this._cdr.markForCheck();
      },
      error: () => {
        const loading = [...this._lazyColumnStatus].filter(([, status]) => status === 'loading').map(([key]) => key);
        this._setLazyStatus(loading, 'error');
        this._scheduleRender();
        this._cdr.markForCheck();
      },
    });
  }

  /**
   * Nouveau `data` : il l'emporte sur les lignes du chargeur et n'entraîne aucun appel. Le parent doit donc fournir dans `data`
   * les colonnes déjà demandées. Seule une colonne dont la réponse est encore en cours est rechargée (cf. ngOnChanges).
   */
  private _onNewData(): void {
    this._loaderSub?.unsubscribe();
    this._loaderRows = null;
    const keepPending = !!this.config?.lazyLoader;
    const settle = [...this._lazyColumnStatus]
      .filter(([, status]) => status !== 'loaded' && !(keepPending && status === 'loading'))
      .map(([key]) => key);
    if (settle.length) this._setLazyStatus(settle, 'loaded');
  }

  private _hasPendingLazyColumns(): boolean {
    return [...this._lazyColumnStatus.values()].includes('loading');
  }

  /** Sans chargeur ni écouteur, la colonne demandée resterait en skeleton sans que rien ne l'explique. */
  private _warnIfNoLazySource(columns: TableColumnProvider<T>[]): void {
    if (this._lazyWarned || this.resolvedConfig.lazyLoader || this.lazyColumnsRequested.observed || !isDevMode()) return;
    this._lazyWarned = true;
    console.warn(
      `[jquery-table] Colonne lazy activée (${columns.map(c => c.key).join(', ')}) mais ni config.lazyLoader ni (lazyColumnsRequested) ne sont définis : `
      + 'aucune requête n\'est lancée et le skeleton restera affiché.',
    );
  }

  /** De nouvelles `data` sont arrivées : toutes les colonnes demandées sont considérées comme prêtes. */
  private _settleLazyColumns(): void {
    const waiting = [...this._lazyColumnStatus].filter(([, status]) => status !== 'loaded').map(([key]) => key);
    if (waiting.length) this._setLazyStatus(waiting, 'loaded');
  }

  private _applyLazyError(): void {
    const from = this.lazyError ? 'loading' : 'error';
    const keys = [...this._lazyColumnStatus].filter(([, status]) => status === from).map(([key]) => key);
    if (keys.length) this._setLazyStatus(keys, this.lazyError ? 'error' : 'loading');
  }

  private _setLazyStatus(keys: string[], status: 'loading' | 'loaded' | 'error'): void {
    const next = new Map(this._lazyColumnStatus);
    keys.forEach(key => next.set(key, status));
    this._lazyColumnStatus = next;
  }

  toggleGroupCollapse(groupKey: string): void {
    this._groupBy.toggleGroupCollapse(groupKey, (key) => {
      this._ngZone.runOutsideAngular(() => this._scheduleDeferred(() => this.scrollToGroupHeader(key)));
    });
  }

  private scrollToGroupHeader(groupKey: string): void {
    const container = this.tableBodyScrollRef?.nativeElement;
    if (!container) return;
    const row = container.querySelector<HTMLElement>(`tr[data-group-key="${CSS.escape(groupKey)}"]`);
    if (!row) return;
    const containerRect = container.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    const currentScrollTop = container.scrollTop;
    const targetScrollTop = currentScrollTop + (rowRect.top - containerRect.top);
    container.scrollTo({ top: targetScrollTop, behavior: 'smooth' });
  }

  isGroupCollapsed(groupKey: string): boolean {
    return this._groupBy.isGroupCollapsed(groupKey);
  }

  groupPageBack(groupKey: string): void {
    this._groupBy.groupPageBack(groupKey);
  }

  groupPageForward(groupKey: string, totalCount: number): void {
    this._groupBy.groupPageForward(groupKey, totalCount);
  }

  get hasAddableColumns(): boolean {
    return this._organizer.menuBaseFields.length > 0 || this._organizer.menuOptionalFields.length > 0;
  }

  get menuBaseColumns(): TableColumnProvider<T>[] {
    return this._organizer.menuBaseFields;
  }

  get menuOptionalColumns(): TableColumnProvider<T>[] {
    return this._organizer.menuOptionalFields;
  }

  get availableColumnsToAdd(): TableColumnProvider<T>[] {
    const activeKeys = new Set(this.activeFields.map((column) => column.key));
    return (this.resolvedConfig.columns || []).filter((c) => c.optional && !activeKeys.has(c.key));
  }

  get allowColumnRemoval(): boolean {
    return this._organizer.allowFieldRemoval;
  }

  get hasSliceConfig(): boolean {
    return (this.resolvedConfig.slices?.length ?? 0) > 0;
  }

  get showSlicePanel(): boolean {
    return this._showSlicePanel;
  }

  onSlicePanelCollapsedChange(collapsed: boolean): void {
    this._slicePanelCollapsed = collapsed;
    this._cdr.markForCheck();
  }

  private _recomputeShowSlicePanel(): void {
    const hasPendingDynamicSlices = (this._pendingDynamicSliceKeys?.length ?? 0) > 0;
    const hasCfg = this._sliceConfigs.length > 0
      || this._organizer.sliceBy.activeDynamicFields.length > 0
      || hasPendingDynamicSlices;
    const wasVisible = this._showSlicePanel;
    this._showSlicePanel = hasCfg && this._resolvedData.length > 0;
    // Les données viennent d'arriver : appliquer les dynamic slices et les filtres en attente.
    // Les slices dynamiques sont ajoutées avant les filtres pour rendre leurs clés disponibles.
    if (!wasVisible && this._showSlicePanel && (this._pendingSliceFilters || this._pendingDynamicSliceKeys)) {
      const filters = this._pendingSliceFilters;
      const dynamicKeys = this._pendingDynamicSliceKeys;
      this._pendingSliceFilters = null;
      this._pendingDynamicSliceKeys = null;
      const allCols = this.resolvedConfig.columns ?? [];
      this._scheduleDeferred(() => {
        if (dynamicKeys) {
          dynamicKeys.forEach(key => {
            const col = allCols.find(c => c.key === key);
            if (col) this.addDynamicSlice(col);
          });
        }
        if (filters && this.slicePanelRef) {
          this.slicePanelRef.restoreFilters(filters);
        }
        this._cdr.markForCheck();
      });
    }
  }

  get showAddSliceButton(): boolean {
    return this._organizer.showSliceBySection;
  }

  /** Nettoyé par liste blanche avant rendu : le sanitizer Angular retirerait <svg>/<path>. */
  svgHtml(svg: string | undefined): SafeHtml | null {
    if (!svg) return null;
    let safe = this._svgHtmlCache.get(svg);
    if (!safe) {
      safe = this._sanitizer.bypassSecurityTrustHtml(sanitizeSvgMarkup(svg));
      this._svgHtmlCache.set(svg, safe);
    }
    return safe;
  }

  get staticSlicesForMenu(): Array<{ key: string; title: string; icon?: string; iconFontSet?: OrganizerIconFontSet; iconSvg?: string }> {
    return this._organizer.staticSlicesForMenu;
  }

  get availableColumnsForDynamicSlice(): TableColumnProvider<T>[] {
    return this._organizer.sliceBy.availableForDynamic;
  }

  isStaticSliceVisible(columnKey: string): boolean {
    return !this._staticSliceHiddenKeys.has(columnKey);
  }

  toggleStaticSlice(columnKey: string): void {
    const next = new Set(this._staticSliceHiddenKeys);
    if (next.has(columnKey)) next.delete(columnKey);
    else next.add(columnKey);
    this._staticSliceHiddenKeys = next;
    this._organizer.updateHiddenStaticKeys(this._staticSliceHiddenKeys);
    // Le panneau retire la sélection du slice masqué et réémet le filtre des autres.
    this._setSliceConfigs(this._computeSliceConfigs());
    this._recomputeShowSlicePanel();
    this._requestLazyColumns();
    this._scheduleRender();
    this._cdr.markForCheck();
  }

  addDynamicSlice(column: TableColumnProvider<T>): void {
    this.slicePanelRef?.addDynamicSlice(column);
  }

  get allDynamicSliceColumns(): TableColumnProvider<T>[] {
    return this._allDynamicSliceColumns;
  }

  isDynamicSliceActive(key: string): boolean {
    return this._organizer.isDynamicSliceActive(key);
  }

  toggleDynamicSlice(col: TableColumnProvider<T>): void {
    if (this.isDynamicSliceActive(col.key)) {
      this.removeDynamicSliceByKey(col.key);
    } else {
      this.addDynamicSlice(col);
    }
  }

  onSliceFilterChange(pred: (row: T) => boolean): void {
    this.activeSliceFilter = pred;
    this._preservePageIndex = 0;
    this.refreshViewModel();
    this.paginator?.firstPage();
  }

  onDynamicSliceKeysChange(keys: string[]): void {
    this._organizer.onDynamicSliceKeysChange(keys);
    this._recomputeShowSlicePanel();
    this._requestLazyColumns();
    this._cdr.markForCheck();
  }

  get emptyStateLabel(): string {
    return this.resolvedConfig.labels?.empty || this.i18n.emptyState;
  }

  get loadingStateLabel(): string {
    return this.resolvedConfig.labels?.loading || this.i18n.loadingState;
  }

  get effectiveIsLoading(): boolean {
    return this.isLoading;
  }

  get isEmpty(): boolean {
    // _pendingRender : le rendu interne n'est pas encore terminé → pas de message vide prématuré
    return !this.isLoading && this._pendingRender === null && this._allFilteredRows.length === 0;
  }

  get showPagination(): boolean {
    if (this.activeGroupByKey !== null) return false;
    return this.resolvedConfig.pagination?.enabled !== false;
  }

  get resolvedPaginationShowFirstLastButtons(): boolean {
    return this.resolvedConfig.pagination?.showFirstLastButtons !== false;
  }

  get isColumnDragDropEnabled(): boolean {
    return this._organizer.isFieldDragDropEnabled;
  }

  get totalRows(): number {
    return this.activeGroupByKey
      ? this.tableDataSource.data.filter((r) => !r[GROUP_HEADER_MARKER]).length
      : this._allFilteredRows.length;
  }

  // ── Gestion des colonnes

  onAddColumn(column: TableColumnProvider<T>): void {
    this._seedColumnWidths();
    this._organizer.addField(column);
    this._preservePageIndex = this.paginator?.pageIndex ?? null;
    this.refreshViewModel();

    this.addRequested.emit();
    this.columnAdded.emit(column);
  }

  onColumnVisibilityChange(column: TableColumnProvider<T>, checked: boolean): void {
    const isVisible = this._organizer.isFieldVisible(column.key);

    if (checked && !isVisible) {
      this.onAddColumn(column);
      return;
    }

    if (!checked && isVisible) {
      this._seedColumnWidths();
      const removed = this._organizer.removeField(column.key);
      if (!removed) return;
      this._preservePageIndex = this.paginator?.pageIndex ?? null;
      this.refreshViewModel();
      this.columnRemoved.emit(column);
    }
  }

  isColumnVisible(columnKey: string): boolean {
    return this.activeFields.some(c => c.key === columnKey);
  }

  onRemoveColumn(columnKey: string, event?: Event): void {
    event?.stopPropagation();
    const column = this.activeFields.find(item => item.key === columnKey);
    if (!column) return;
    this._seedColumnWidths();
    const removed = this._organizer.removeField(columnKey);
    if (!removed) return;
    this.refreshViewModel();
    this.columnRemoved.emit(column);
  }

  // ── Lignes

  private _rebuildCellDefMap(): void {
    this._cellDefMap = new Map(
      (this._cellDefs ?? []).map(d => [d.columnKey, d.template] as [string, TemplateRef<{ $implicit: any; index: number; value: any }>])
    );
  }

  getCellTemplate(key: string): TemplateRef<{ $implicit: any; index: number; value: any }> | null {
    return this._cellDefMap.get(key) ?? null;
  }

  get hasCustomCellDefs(): boolean {
    return this._cellDefMap.size > 0;
  }

  get hasRowClickHandler(): boolean {
    return this.rowSelected.observed || !!this.resolvedConfig.onRowSelected;
  }

  rowActionLabel(row: any): string {
    return `Sélectionner la ligne ${(row?.[ROW_INDEX_KEY] ?? 0) + 1}`;
  }

  /** Largeur minimale effective d'une colonne : son `minWidth`, sinon `columnMinWidth` du tableau. */
  private _effectiveMinWidth(col: TableColumnProvider<T>): number | undefined {
    return col.minWidth ?? this.resolvedConfig.columnMinWidth;
  }

  /** Largeur minimale du tableau en px, calculée depuis les largeurs explicites des colonnes actives
   * (redimensionnement, `width` en px ou largeur minimale effective). Retourne null si aucune colonne n'a de largeur explicite
   * (le tableau remplit alors 100% du conteneur). Une colonne sans largeur explicite ne contribue pas. */
  get tableMinWidth(): string | null {
    let sum = 0;
    let hasExplicitWidth = false;
    for (const col of this.activeFields) {
      if (this._columnWidths[col.key] != null) {
        sum += this._columnWidths[col.key];
        hasExplicitWidth = true;
        continue;
      }
      const px = col.width?.trim().toLowerCase().endsWith('px') ? Number.parseFloat(col.width) : NaN;
      const minWidth = this._effectiveMinWidth(col);
      if (!Number.isNaN(px)) {
        sum += px;
        hasExplicitWidth = true;
      } else if (minWidth != null) {
        sum += minWidth;
        hasExplicitWidth = true;
      }
    }
    return hasExplicitWidth ? sum + 'px' : null;
  }


  trackColumnFn = (_index: number, column: TableColumnProvider<T>): string => column.key;

  trackRowFn = (_index: number, row: any): any => {
    if (row[GROUP_HEADER_MARKER]) return `__group_${row[ROW_GROUP_KEY]}`;
    if (row[ROW_GROUP_KEY] !== undefined) return `__row_${row[ROW_GROUP_KEY]}_${row[ROW_INDEX_KEY] ?? _index}`;
    return row[ROW_INDEX_KEY] ?? _index;
  };

  getRowClass(row: any): string | string[] | Record<string, boolean> {
    const fn = this.resolvedConfig.rowClass;
    if (!fn || row?.[GROUP_HEADER_MARKER]) return {};
    return fn(row[ROW_RAW_KEY] ?? row, row[ROW_INDEX_KEY] ?? 0);
  }

  onRowClick(row: any, event: MouseEvent | null): void {
    if (row?.[GROUP_HEADER_MARKER]) return;
    if (!this.hasRowClickHandler) return;
    const resolved = (row?.[ROW_RAW_KEY] ?? row) as T;
    this.resolvedConfig.onRowSelected?.(resolved, event);
    this.rowSelected.emit(resolved);
  }

  // ── Drag & drop

  onHeaderDragStart(columnKey: string, event: DragEvent): void {
    if (!this.isColumnDragDropEnabled && !this._editMode) {
      return;
    }

    this.draggedColumnKey = columnKey;
    this.dragOverColumnKey = null;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', columnKey);
      this._setDragGhost(columnKey, event.dataTransfer);
    }
  }

  /** Aperçu de drag : une pastille portant le libellé de la colonne, à la place de la capture native de l'en-tête. */
  private _setDragGhost(columnKey: string, dataTransfer: DataTransfer): void {
    const column = this._columnMap.get(columnKey);
    if (!column || typeof document === 'undefined' || typeof dataTransfer.setDragImage !== 'function') return;
    const shell = this.tableShellRef?.nativeElement;
    const primary = (shell ? getComputedStyle(shell).getPropertyValue('--jqt-primary-color').trim() : '') || '#3b82f6';
    const ghost = document.createElement('div');
    ghost.textContent = this.colLabel(column);
    Object.assign(ghost.style, {
      position: 'fixed', top: '-1000px', left: '-1000px', padding: '7px 16px', borderRadius: '8px',
      background: primary, color: '#fff', font: '600 13px/1.2 sans-serif', whiteSpace: 'nowrap',
      boxShadow: '0 4px 12px rgba(0,0,0,.25)',
    });
    document.body.appendChild(ghost);
    dataTransfer.setDragImage(ghost, 14, 16);
    setTimeout(() => ghost.remove(), 0);
  }

  onHeaderKeyDown(columnKey: string, event: KeyboardEvent): void {
    if ((!this.isColumnDragDropEnabled && !this._editMode)
      || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;

    const currentIndex = this.activeFields.findIndex(column => column.key === columnKey);
    const targetIndex = event.key === 'ArrowLeft' ? currentIndex - 1 : currentIndex + 1;
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= this.activeFields.length) return;

    event.preventDefault();
    const reordered = [...this.activeFields];
    [reordered[currentIndex], reordered[targetIndex]] = [reordered[targetIndex], reordered[currentIndex]];
    this._organizer.setActiveFields(reordered);
    this.refreshViewModel();
  }

  onHeaderDragOver(columnKey: string, event: DragEvent): void {
    if ((!this.isColumnDragDropEnabled && !this._editMode) || !this.draggedColumnKey) {
      return;
    }

    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    this.dragOverColumnKey = columnKey;
  }

  onHeaderDrop(targetColumnKey: string, event: DragEvent): void {
    if ((!this.isColumnDragDropEnabled && !this._editMode) || !this.draggedColumnKey) {
      return;
    }

    event.preventDefault();

    const moved = this._organizer.reorderFields(this.draggedColumnKey, targetColumnKey);
    if (!moved) {
      this.onHeaderDragEnd();
      return;
    }

    this.refreshViewModel();
    this.onHeaderDragEnd();
  }

  onHeaderDragEnd(): void {
    this.draggedColumnKey = null;
    this.dragOverColumnKey = null;
  }

  isHeaderDropTarget(columnKey: string): boolean {
    return !!this.draggedColumnKey && this.dragOverColumnKey === columnKey && this.draggedColumnKey !== columnKey;
  }

  /** Côté d'insertion de la colonne glissée par rapport à la colonne survolée (selon le sens du déplacement). */
  headerDropSide(columnKey: string): 'before' | 'after' | null {
    if (!this.isHeaderDropTarget(columnKey)) return null;
    const from = this.activeFields.findIndex(c => c.key === this.draggedColumnKey);
    const to = this.activeFields.findIndex(c => c.key === columnKey);
    if (from < 0 || to < 0) return null;
    return from < to ? 'after' : 'before';
  }

  // ── Préférences : mode édition

  /** L'épinglage est incompatible avec l'édition (réordonnancement, resize) : les colonnes épinglées sont libérées à l'entrée et restaurées par « Annuler ». */
  enterEditMode(): void {
    if (this._editMode) return;
    this._editSnapshot = {
      fields: [...this.activeFields],
      widths: { ...this._columnWidths },
      pinned: [...this._pinnedColumnKeys],
      pinnedIndexes: new Map(this._pinnedOriginalIndexes),
    };
    if (this._pinnedColumnKeys.length) {
      this._unpinAllColumns();
      this.refreshViewModel();
    }
    this._editMode = true;
    this._preferencesMessage = null;
    this._cdr.markForCheck();
  }

  /** Termine l'édition en conservant l'ordre et les largeurs courants. */
  confirmEditMode(): void {
    this._endEditGestures();
    this._editSnapshot = null;
    this._editMode = false;
    this._cdr.markForCheck();
  }

  /** Termine l'édition en restaurant l'ordre et les largeurs d'avant l'édition. */
  cancelEditMode(): void {
    this._endEditGestures();
    const snapshot = this._editSnapshot;
    this._editSnapshot = null;
    this._editMode = false;
    if (snapshot) {
      this._columnWidths = snapshot.widths;
      this._pinnedColumnKeys = snapshot.pinned;
      this._pinnedOriginalIndexes = snapshot.pinnedIndexes;
      this._organizer.setActiveFields(snapshot.fields);
      this.refreshViewModel();
    }
    this._cdr.markForCheck();
  }

  private _endEditGestures(): void {
    this._resizeState?.stop(true);
    this.onHeaderDragEnd();
  }

  private static readonly MIN_COLUMN_WIDTH = 60;
  private static readonly MAX_AUTOFIT_WIDTH = 600;
  private static readonly AUTOFIT_MAX_ROWS = 200;

  private _columnKeyOf(cell: HTMLElement): string | null {
    const colClass = Array.from(cell.classList).find(c => c.startsWith('mat-column-'));
    return colClass ? colClass.replace('mat-column-', '') : null;
  }

  /** Fige la largeur courante de toutes les colonnes (sans effet visuel) pour qu'un resize n'en décale aucune autre. */
  private _seedColumnWidths(): void {
    const headEl = this.tableHeadViewportRef?.nativeElement;
    if (!headEl) return;
    headEl.querySelectorAll<HTMLElement>('th.mat-mdc-header-cell').forEach(thEl => {
      const colKey = this._columnKeyOf(thEl);
      if (colKey && this._columnWidths[colKey] == null && thEl.offsetWidth > 0) {
        this._columnWidths = { ...this._columnWidths, [colKey]: thEl.offsetWidth };
      }
    });
  }

  private _headerCellOf(columnKey: string): HTMLElement | null {
    const cells = this.tableHeadViewportRef?.nativeElement.querySelectorAll<HTMLElement>('th.mat-mdc-header-cell');
    return Array.from(cells ?? []).find(c => this._columnKeyOf(c) === columnKey) ?? null;
  }

  private _applyColumnWidth(columnKey: string, width: number): number {
    const next = Math.max(TableComponent.MIN_COLUMN_WIDTH, Math.round(width));
    this._columnWidths = { ...this._columnWidths, [columnKey]: next };
    return next;
  }

  /** Démarre le resize d'une colonne (pointerdown sur la poignée droite : souris, tactile ou stylet). */
  onResizePointerDown(columnKey: string, event: PointerEvent): void {
    if (!this._editMode || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    event.stopPropagation();

    const handle = event.currentTarget as HTMLElement | null;
    const th = handle?.closest('th') as HTMLElement | null;
    if (!handle || !th) return;

    this._resizeState?.stop(true);
    const previousWidths = this._columnWidths;
    this._seedColumnWidths();
    try { handle.setPointerCapture(event.pointerId); } catch { /* pointeur synthétique ou déjà relâché */ }

    let frame: number | null = null;
    let lastX = event.clientX;
    const apply = () => {
      frame = null;
      const state = this._resizeState;
      if (!state) return;
      this.resizingWidth = this._applyColumnWidth(state.key, state.startWidth + lastX - state.startX);
      // detectChanges() pour forcer la mise à jour immédiate en mode OnPush
      // (les listeners window tournent hors zone Angular avec runOutsideAngular)
      this._cdr.detectChanges();
    };
    const onMove = (e: PointerEvent) => {
      lastX = e.clientX;
      if (frame === null) frame = requestAnimationFrame(apply);
    };
    const onUp = () => stop(false);
    const onCancel = () => stop(true);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') stop(true); };
    const stop = (cancel: boolean) => {
      if (frame !== null) cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
      try { handle.releasePointerCapture(event.pointerId); } catch { /* déjà relâché */ }
      if (!this._resizeState) return;
      if (cancel) this._columnWidths = previousWidths;
      this._resizeState = null;
      this.resizingKey = null;
      if (!this._destroyed) this._cdr.detectChanges();
    };

    this._resizeState = { key: columnKey, startX: event.clientX, startWidth: th.offsetWidth, stop };
    this.resizingKey = columnKey;
    this.resizingWidth = th.offsetWidth;
    this._cdr.detectChanges();

    // Listeners hors zone Angular pour éviter des cycles CD à chaque mouvement
    this._ngZone.runOutsideAngular(() => {
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('keydown', onKey);
    });
  }

  /** Clavier sur la poignée : ←/→ ±10 px (Maj : ±40 px), Entrée ajuste au contenu, Début réinitialise. */
  onResizeKeyDown(columnKey: string, event: KeyboardEvent): void {
    if (!this._editMode) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const th = this._headerCellOf(columnKey);
      if (!th) return;
      event.preventDefault();
      event.stopPropagation();
      this._seedColumnWidths();
      const step = (event.shiftKey ? 40 : 10) * (event.key === 'ArrowRight' ? 1 : -1);
      this._applyColumnWidth(columnKey, (this._columnWidths[columnKey] ?? th.offsetWidth) + step);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      this.autoFitColumn(columnKey);
      return;
    } else if (event.key === 'Home') {
      event.preventDefault();
      event.stopPropagation();
      this.resetColumnWidth(columnKey);
      return;
    } else {
      return;
    }
    this._cdr.detectChanges();
  }

  /** Double-clic sur la poignée : ajuste au contenu ; Alt + double-clic : revient à la largeur d'origine. */
  onResizeDblClick(columnKey: string, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (event.altKey) this.resetColumnWidth(columnKey);
    else this.autoFitColumn(columnKey);
  }

  /** Revient à la largeur d'origine (config) de la colonne. */
  resetColumnWidth(columnKey: string): void {
    if (this._columnWidths[columnKey] == null) return;
    const { [columnKey]: _removed, ...rest } = this._columnWidths;
    this._columnWidths = rest;
    this._cdr.detectChanges();
  }

  /** Ajuste la colonne à son contenu le plus large (en-tête et lignes affichées), mesuré hors écran. */
  autoFitColumn(columnKey: string): void {
    const area = this.tableBodyScrollRef?.nativeElement.parentElement;
    const index = this.renderedColumns.indexOf(columnKey);
    if (!area || index < 0 || typeof document === 'undefined') return;

    const sources: HTMLElement[] = [];
    const headerCell = this.tableHeadViewportRef?.nativeElement.querySelector('tr.mat-mdc-header-row')?.children[index];
    if (headerCell) sources.push(headerCell as HTMLElement);
    const rows = Array.from(this.tableBodyScrollRef!.nativeElement.querySelectorAll('tr.mat-mdc-row')).slice(0, TableComponent.AUTOFIT_MAX_ROWS);
    rows.forEach(row => { const cell = row.children[index]; if (cell) sources.push(cell as HTMLElement); });
    if (sources.length === 0) return;

    const probe = document.createElement('table');
    probe.className = 'jquery-table';
    probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;top:0;left:0;width:auto;table-layout:auto;white-space:nowrap';
    const body = probe.createTBody();
    sources.forEach(source => {
      const clone = source.cloneNode(true) as HTMLElement;
      clone.style.width = 'auto';
      clone.style.minWidth = '0';
      clone.style.maxWidth = 'none';
      clone.style.position = 'static';
      body.insertRow().appendChild(clone);
    });
    area.appendChild(probe);
    const width = probe.offsetWidth;
    probe.remove();

    this._seedColumnWidths();
    this._applyColumnWidth(columnKey, Math.min(width + 2, TableComponent.MAX_AUTOFIT_WIDTH));
    this._cdr.detectChanges();
  }

  /** Largeur CSS d'une colonne : px figé, sinon `width` de config (en % résolu en px par `_percentColumnWidths`), sinon largeur minimale effective, sinon auto. */
  getColumnWidth(key: string): string {
    if (this._columnWidths[key] != null) return this._columnWidths[key] + 'px';
    const col = this._columnMap.get(key);
    if (col?.width) {
      const px = this._tableViewportWidth !== null ? this._percentColumnWidths().get(key) : undefined;
      return px != null ? px + 'px' : col.width;
    }
    const minWidth = col ? this._effectiveMinWidth(col) : undefined;
    if (minWidth != null) return minWidth + 'px';
    return 'auto';
  }

  /** Largeurs px des colonnes en % (non figées). Chaque colonne reçoit sa part du viewport, mais jamais moins que son minWidth :
   * les colonnes sous leur plancher sont fixées à celui-ci et le reste se partage proportionnellement à leurs %.
   * Les colonnes à largeur px fixe (non figées) sont retirées du viewport avant ce partage.
   * Le total ne dépasse donc pas le viewport, sauf si les planchers seuls le dépassent.
   * Vide tant qu'aucun plancher n'est atteint : les % restent alors tels quels. */
  private _percentColumnWidths(): Map<string, number> {
    const viewport = this._tableViewportWidth ?? 0;
    const cache = this._percentWidthsCache;
    if (cache && cache.viewport === viewport && cache.columns === this.activeFields && cache.frozen === this._columnWidths && cache.map === this._columnMap) {
      return cache.widths;
    }
    const pct = (c: TableColumnProvider<T>) => Number.parseFloat(c.width ?? '0');
    const pool = this.activeFields.filter(c => this._columnWidths[c.key] == null && c.width?.trim().endsWith('%'));
    const fixedPx = this.activeFields
      .filter(c => this._columnWidths[c.key] == null && c.width?.trim().toLowerCase().endsWith('px'))
      .reduce((sum, c) => sum + Number.parseFloat(c.width ?? '0'), 0);
    const widths = new Map<string, number>();
    let free = pool;
    let space = Math.max(0, (viewport - fixedPx) * pool.reduce((sum, c) => sum + pct(c), 0) / 100);
    let pinned = true;
    while (pinned && free.length) {
      pinned = false;
      const totalPct = free.reduce((sum, c) => sum + pct(c), 0);
      for (const col of free) {
        const floor = this._effectiveMinWidth(col) ?? 0;
        if (totalPct > 0 && (pct(col) / totalPct) * space < floor) {
          widths.set(col.key, floor);
          space = Math.max(0, space - floor);
          free = free.filter(c => c !== col);
          pinned = true;
          break;
        }
      }
    }
    if (widths.size > 0) {
      const totalPct = free.reduce((sum, c) => sum + pct(c), 0);
      for (const col of free) {
        widths.set(col.key, totalPct > 0 ? Math.floor((pct(col) / totalPct) * space) : 0);
      }
    }
    this._percentWidthsCache = { viewport, columns: this.activeFields, frozen: this._columnWidths, map: this._columnMap, widths };
    return widths;
  }

  // ── Épinglage de colonne

  get isPinningEnabled(): boolean {
    return this.resolvedConfig.pinning?.enabled !== false;
  }

  isColumnPinned(key: string): boolean {
    return this._pinnedColumnKeys.includes(key);
  }

  /** Nombre maximal de colonnes épinglées (`pinning.maxColumns`, 3 par défaut). */
  get maxPinnedColumns(): number {
    const max = this.resolvedConfig.pinning?.maxColumns;
    return typeof max === 'number' && max >= 1 ? Math.min(Math.floor(max), 12) : 3;
  }

  /** Le bouton est proposé quand le tableau défile, ou toujours pour une colonne déjà épinglée (pour pouvoir la désépingler). */
  showPinButton(key: string): boolean {
    return this.isPinningEnabled && !this._editMode && (this._isScrollable || this.isColumnPinned(key));
  }

  /** Une colonne déjà épinglée peut toujours être désépinglée ; une autre ne peut l'être que sous la limite `maxPinnedColumns`. */
  canPinColumn(key: string): boolean {
    return this.isColumnPinned(key) || this._pinnedColumnKeys.length < this.maxPinnedColumns;
  }

  pinButtonTitle(key: string): string {
    if (this.isColumnPinned(key)) return 'Désépingler la colonne';
    if (!this.canPinColumn(key)) {
      const max = this.maxPinnedColumns;
      return `Limite atteinte : ${max} colonne${max > 1 ? 's' : ''} épinglée${max > 1 ? 's' : ''} au maximum`;
    }
    return 'Épingler à gauche';
  }

  /** Épingle la colonne (placée après les colonnes déjà épinglées) ou la désépingle si elle l'était. Sans effet au-delà de `maxPinnedColumns`. */
  togglePinColumn(key: string): void {
    if (!this.isPinningEnabled || this._editMode || !this.canPinColumn(key)) return;
    if (this.isColumnPinned(key)) {
      this._unpinColumn(key);
    } else {
      const unpinned = this._organizer.fields.activeFields.filter(c => !this.isColumnPinned(c.key));
      this._pinnedOriginalIndexes.set(key, unpinned.findIndex(c => c.key === key));
      this._pinnedColumnKeys = [...this._pinnedColumnKeys, key];
    }
    this.refreshViewModel();
  }

  /**
   * Remet la colonne à sa position d'origine parmi les colonnes non épinglées (index mémorisé avant l'épinglage,
   * puis sauvegardé dans les préférences). Sans index connu (anciennes préférences), elle retrouve sa place selon l'ordre de la config.
   */
  private _unpinColumn(key: string): void {
    let index = this._pinnedOriginalIndexes.get(key);
    this._pinnedOriginalIndexes.delete(key);
    this._pinnedColumnKeys = this._pinnedColumnKeys.filter(k => k !== key);
    const fields = this._organizer.fields.activeFields;
    const column = fields.find(c => c.key === key);
    if (!column) return;
    const pinned = this._pinnedColumnKeys.map(k => fields.find(c => c.key === k)).filter((c): c is TableColumnProvider<T> => !!c);
    const rest = fields.filter(c => c !== column && !pinned.includes(c));
    if (index === undefined || index < 0) {
      const configOrder = (this.resolvedConfig.columns ?? []).map(c => c.key);
      const rank = (c: TableColumnProvider<T>): number => {
        const position = configOrder.indexOf(c.key);
        return position < 0 ? Number.MAX_SAFE_INTEGER : position;
      };
      index = rest.filter(c => rank(c) < rank(column)).length;
    }
    rest.splice(Math.min(index, rest.length), 0, column);
    this._organizer.setActiveFields([...pinned, ...rest]);
  }

  /** Libère toutes les colonnes épinglées, la dernière épinglée en premier pour que chacune retrouve sa place d'origine. */
  private _unpinAllColumns(): void {
    [...this._pinnedColumnKeys].reverse().forEach(key => this._unpinColumn(key));
    this._pinnedColumnKeys = [];
    this._pinnedOriginalIndexes.clear();
  }

  /** Garantit que les colonnes épinglées restent en tête de activeFields, dans leur ordre d'épinglage.
   * Retire de l'épinglage les colonnes qui ne sont plus visibles. */
  private _applyPinnedOrder(): void {
    if (!this.isPinningEnabled || this._pinnedColumnKeys.length === 0) return;
    const fields = this._organizer.fields.activeFields;
    if (fields.length === 0) return;
    const pinned = this._pinnedColumnKeys.map(k => fields.find(c => c.key === k)).filter((c): c is TableColumnProvider<T> => !!c);
    if (pinned.length !== this._pinnedColumnKeys.length) {
      this._pinnedColumnKeys = pinned.map(c => c.key);
      [...this._pinnedOriginalIndexes.keys()].filter(k => !this._pinnedColumnKeys.includes(k)).forEach(k => this._pinnedOriginalIndexes.delete(k));
    }
    const ordered = [...pinned, ...fields.filter(c => !pinned.includes(c))];
    if (ordered.every((c, i) => c === fields[i])) return;
    this._organizer.setActiveFields(ordered);
  }

  // ── Préférences : save / clear

  savePreferences(): void {
    if (!this._preferencesManager) return;
    const dynamicSliceKeys = this._organizer.sliceBy.activeDynamicFields.map(c => c.key);
    const config: import('../jquery-table.model').SavedTableConfig = {
      search:              this.searchQuery || undefined,
      groupBy:             this.activeGroupByKey,
      columnOrder:         this.activeFields.map(c => c.key),
      visibleColumns:      this.activeFields.map(c => c.key),
      pageSize:            this.paginator?.pageSize ?? this.pageSize,
      groupPageSize:       this.groupPageSize,
      columnWidths:        Object.keys(this._columnWidths).length ? { ...this._columnWidths } : undefined,
      pinnedColumns:       [...this._pinnedColumnKeys],
      pinnedColumn:        this._pinnedColumnKeys[0] ?? null,
      pinnedOriginalIndexes: Object.fromEntries(
        this._pinnedColumnKeys.filter(k => this._pinnedOriginalIndexes.has(k)).map(k => [k, this._pinnedOriginalIndexes.get(k)!])
      ),
      slicePanelCollapsed: this._slicePanelCollapsed,
      hiddenSliceKeys:     [...this._staticSliceHiddenKeys],
      dynamicSliceKeys:    dynamicSliceKeys.length ? dynamicSliceKeys : undefined,
      sliceFilters:        this.slicePanelRef ? this.slicePanelRef.getActiveFilters() : undefined,
      sort:                this._activeSort.active && this._activeSort.direction
                             ? { active: this._activeSort.active, direction: this._activeSort.direction }
                             : undefined,
      groupSortOrder:      this._groupBy.groupSortOrder,
      groupSortBy:         this._groupBy.groupSortBy,
    };
    this._preferencesManager.save(config);
    this._hasSavedConfig = true;
    this._showPreferencesMessage(this.i18n.preferencesSavedMessage);
  }

  clearPreferences(): void {
    if (!this._preferencesManager) return;
    this._preferencesManager.clear();
    this._hasSavedConfig = false;

    // Capturer les dynamic slices actives AVANT le reset (resetToDefaults() les vide)
    const dynamicSlicesToRemove = this._organizer.sliceBy.activeDynamicFields.slice();

    // Reset complet de l'état vers les valeurs par défaut de la config
    this.searchQuery = '';
    this._columnWidths = {};
    this._pinnedColumnKeys = [];
    this._pinnedOriginalIndexes.clear();
    this._slicePanelCollapsed = false;
    // Synchroniser l'état interne du slice-panel : si le composant est en état collapsed
    // (l'utilisateur l'avait fermé après la sauvegarde), le rouvrir explicitement pour
    // éviter que display:none soit retiré mais que isCollapsed interne reste à true.
    if (this.slicePanelRef?.isCollapsed) {
      this.slicePanelRef.togglePanel();
    }
    this._groupBy.reset();
    this._groupBy.setDefaultCollapsed(false);
    this._groupBy.groupSortOrder = 'asc';
    this._groupBy.groupSortBy = 'key';
    this._userPageSize = null;
    this.pageSize = this.resolvePageSize();
    if (this.paginator) this.paginator.pageSize = this.pageSize;
    this.groupPageSize = this.resolveDefaultGroupPageSize();

    // Slices statiques : revenir aux seules celles cachées par la config (pas par l'utilisateur)
    this._staticSliceHiddenKeys = new Set(this._configHiddenKeys);
    this._organizer.updateHiddenStaticKeys(this._staticSliceHiddenKeys);

    // Colonnes et groupBy : reset via la facade (retire les optionnelles, remet l'ordre config)
    this._organizer.resetToDefaults();
    this._defaultGroupByApplied = false;

    // Dynamic slices : les retirer du slice panel avec la liste capturée avant le reset
    dynamicSlicesToRemove.forEach(col => {
      this.slicePanelRef?.removeDynamicSliceByKey(col.key);
    });

    // Filtre de slice actif
    this.activeSliceFilter = () => true;
    if (this.slicePanelRef) this.slicePanelRef.restoreFilters({});

    // Tri de colonne : retour au tri non défini ; le defaultSort de la config reste affiché s'il existe
    this._setSortState('', '');
    const defaultSort = this.resolvedConfig.defaultSort;
    if (defaultSort) {
      this._matSortActive = defaultSort.active;
      this._matSortDirection = defaultSort.direction;
    }

    // Rafraîchit toute la vue
    this.activeFields = this._organizer.fields.activeFields;
    this.renderedColumns = this.activeFields.map(c => c.key);
    this._pendingDynamicSliceKeys = null;
    this._pendingSliceFilters = null;
    this.refreshViewModel();

    this._showPreferencesMessage(this.i18n.preferencesClearedMessage);
  }

  private _preferencesMessageTimer: ReturnType<typeof setTimeout> | null = null;

  private _showPreferencesMessage(msg: string): void {
    if (this._preferencesMessageTimer !== null) clearTimeout(this._preferencesMessageTimer);
    this._preferencesMessage = msg;
    this._cdr.markForCheck();
    this._preferencesMessageTimer = setTimeout(() => {
      this._preferencesMessageTimer = null;
      this._preferencesMessage = null;
      this._cdr.markForCheck();
    }, 4000);
  }

  private _applyPreferences(saved: import('../jquery-table.model').SavedTableConfig | null): void {
    if (!saved) return;
    // Recherche
    if (saved.search) this.searchQuery = saved.search;
    // Largeurs colonnes
    if (saved.columnWidths) this._columnWidths = { ...saved.columnWidths };
    // Colonnes épinglées (validées ensuite par _applyPinnedOrder : elles doivent être visibles).
    // `pinnedColumn` (une seule colonne) reste lu pour les préférences enregistrées avant l'épinglage multiple.
    const savedPins = saved.pinnedColumns ?? (saved.pinnedColumn !== undefined ? (saved.pinnedColumn ? [saved.pinnedColumn] : []) : undefined);
    if (savedPins !== undefined && this.isPinningEnabled) {
      this._pinnedColumnKeys = [...new Set(savedPins)].slice(0, this.maxPinnedColumns);
      this._pinnedOriginalIndexes.clear();
      const savedIndexes = saved.pinnedOriginalIndexes;
      if (savedIndexes && typeof savedIndexes === 'object') {
        for (const key of this._pinnedColumnKeys) {
          const index = savedIndexes[key];
          if (Number.isInteger(index) && index >= 0) this._pinnedOriginalIndexes.set(key, index);
        }
      }
    }
    // Group by
    if (saved.groupBy !== undefined) {
      this.setGroupByAndEmit(saved.groupBy);
      if (saved.groupBy) {
        this._groupBy.setDefaultCollapsed(true);
        this._groupBy.reset();
      }
    }
    // Nombre de lignes : valeurs ignorées si elles ne figurent plus dans les options de la config
    if (typeof saved.pageSize === 'number' && this.pageSizeOptions.includes(saved.pageSize)) {
      this._userPageSize = saved.pageSize;
      this.pageSize = saved.pageSize;
      if (this.paginator) this.paginator.pageSize = saved.pageSize;
    }
    if (typeof saved.groupPageSize === 'number'
        && (saved.groupPageSize === 0 || this.pageSizeOptionsGroupBy.includes(saved.groupPageSize))) {
      this.groupPageSize = saved.groupPageSize;
    }
    if (saved.groupSortOrder === 'asc' || saved.groupSortOrder === 'desc') {
      this._groupBy.groupSortOrder = saved.groupSortOrder;
    }
    if (saved.groupSortBy === 'key' || saved.groupSortBy === 'count') {
      this._groupBy.groupSortBy = saved.groupSortBy;
    }
    // État panneau slice
    if (saved.slicePanelCollapsed !== undefined) this._slicePanelCollapsed = saved.slicePanelCollapsed;
    // Slices statiques cachées — on utilise la valeur exacte sauvegardée (pas les defaults de config)
    if (saved.hiddenSliceKeys !== undefined) {
      this._staticSliceHiddenKeys = new Set(saved.hiddenSliceKeys);
      this._organizer.updateHiddenStaticKeys(this._staticSliceHiddenKeys);
    }
    // Colonnes visibles + ordre — reconstruit activeFields en une seule passe.
    // On part de saved.columnOrder (ordre sauvegardé) si disponible, sinon saved.visibleColumns.
    // Cela gère à la fois : colonnes optionnelles ajoutées, colonnes retirées, et réordonnancement.
    const targetKeys = saved.columnOrder ?? saved.visibleColumns;
    if (targetKeys?.length) {
      const allByKey = new Map((this.resolvedConfig.columns ?? []).map(c => [c.key, c]));
      // Colonnes dans l'ordre sauvegardé (on ne garde que celles connues de la config)
      const ordered = targetKeys
        .map(key => allByKey.get(key))
        .filter((c): c is TableColumnProvider<T> => c !== undefined);
      // Colonnes actives actuelllement non présentes dans targetKeys (non-optional passées sous silence)
      // → on les exclut : l'utilisateur avait explicitement choisi ce sous-ensemble
      if (ordered.length > 0) {
        this._organizer.setActiveFields(ordered);
      }
    }
    // Tri de colonne : ignoré si la colonne n'est plus visible ou n'est pas triable (évite un tri invisible)
    const savedSort = saved.sort;
    if (savedSort && (savedSort.direction === 'asc' || savedSort.direction === 'desc')) {
      const column = this._organizer.fields.activeFields.find(c => c.key === savedSort.active);
      if (column && column.sortable !== false) {
        this._setSortState(column.key, savedSort.direction);
      }
    }
    // Filtres actifs du slice panel
    // Filtres actifs du slice panel — toujours stockés en pending :
    // appliqués par _applyPendingDynamicSliceKeys (si dynamic slices) ou
    // par _recomputeShowSlicePanel (quand les données arrivent et rendent le panel visible)
    if (saved.sliceFilters && Object.keys(saved.sliceFilters).length) {
      this._pendingSliceFilters = saved.sliceFilters;
    }

    const activeFilterColumnKeys = Object.entries(saved.sliceFilters ?? {})
      .filter(([key, values]) => key.startsWith('column:') && values.length > 0)
      .map(([key]) => key.slice('column:'.length));
    const staticSliceKeys = new Set(
      (this.resolvedConfig.slices ?? [])
        .map(slice => slice.columnKey)
        .filter((key): key is string => !!key)
    );
    const dynamicSliceKeys = new Set(this._organizer.sliceBy.allDynamicFields.map(field => field.key));

    // Un filtre persistant doit toujours retrouver sa slice : une préférence
    // ancienne ou incomplète ne peut pas laisser un filtre sans panneau visible.
    activeFilterColumnKeys
      .filter(key => staticSliceKeys.has(key))
      .forEach(key => this._staticSliceHiddenKeys.delete(key));
    this._organizer.updateHiddenStaticKeys(this._staticSliceHiddenKeys);

    // Une clé de filtre sur une colonne non statique désigne une slice dynamique.
    // Elle complète dynamicSliceKeys pour les configurations sauvegardées avant
    // que ce champ ne soit persistant.
    const persistedDynamicKeys = [
      ...(saved.dynamicSliceKeys ?? []),
      ...activeFilterColumnKeys,
    ];
    const uniqueDynamicKeys = [...new Set(persistedDynamicKeys)].filter(
      key => !staticSliceKeys.has(key) && dynamicSliceKeys.has(key)
    );
    if (uniqueDynamicKeys.length) {
      this._pendingDynamicSliceKeys = uniqueDynamicKeys;
    }
  }

  canRemoveColumn(column: TableColumnProvider<T>): boolean {
    return (
      this._organizer.allowFieldRemoval &&
      column.removable !== false &&
      this.activeFields.length > 1
    );
  }

  isCellEmpty(value: any): boolean {
    return value === '' || value == null;
  }

  asTitle(value: any): string {
    if (value === null || value === undefined) {
      return '';
    }
    return String(value);
  }

  // ── Export CSV

  onExport(): void {
    this._export.export();
  }

  /** Capture les lignes et l'état actuellement visibles dans un snapshot autonome. */
  createVisualSnapshot(label = this.title || 'Tableau'): VisualSnapshotDraft {
    const warnings: string[] = [];
    if (containsFunction(this.resolvedConfig)) {
      warnings.push('Certaines fonctions de configuration ne sont pas transportables.');
    }
    return {
      type: 'table',
      label,
      config: cloneSerializable({
        title: this.title,
        columns: this.resolvedConfig.columns?.map(column => serializableColumn(column)),
        search: this.resolvedConfig.search,
        pagination: this.resolvedConfig.pagination,
      }),
      state: cloneSerializable({
        search: this.searchQuery,
        groupBy: this.activeGroupByKey,
        columnOrder: this.activeFields.map(column => column.key),
        visibleColumns: this.activeFields.map(column => column.key),
        pageIndex: this.paginator?.pageIndex ?? 0,
        pageSize: this.paginator?.pageSize ?? this.pageSize,
      }),
      data: cloneSerializable(this._allFilteredRows),
      warnings,
    };
  }

  /** Applique l'état compatible et retourne les données à fournir au composant cible. */
  applyVisualSnapshot(snapshot: VisualSnapshot): VisualSnapshotApplyResult {
    if (snapshot.type !== 'table') {
      return { applied: false, restored: [], skipped: ['type'], warnings: ['Le snapshot n\'est pas un tableau.'] };
    }

    const state = snapshot.state as {
      search?: string;
      groupBy?: string | null;
      visibleColumns?: string[];
      columnOrder?: string[];
      columnWidths?: Record<string, number>;
    };
    const available = new Map((this.resolvedConfig.columns ?? []).map(column => [column.key, column]));
    const requestedKeys = state.columnOrder ?? state.visibleColumns ?? [];
    const compatibleKeys = requestedKeys.filter(key => available.has(key));
    const skipped = requestedKeys.filter(key => !available.has(key));
    const restored: string[] = [];

    if (compatibleKeys.length) {
      this._organizer.setActiveFields(compatibleKeys.map(key => available.get(key)!));
      restored.push('columns');
      this.refreshViewModel();
    }
    if (typeof state.search === 'string') {
      this.searchQuery = state.search;
      restored.push('search');
    }
    if (state.groupBy === null || typeof state.groupBy === 'string') {
      const groupKey = state.groupBy && available.has(state.groupBy) ? state.groupBy : null;
      this.setGroupByAndEmit(groupKey);
      restored.push('groupBy');
    }
    if (state.columnWidths) {
      this._columnWidths = { ...state.columnWidths };
      restored.push('columnWidths');
    }
    this.refreshViewModel();
    return {
      applied: true,
      restored,
      skipped,
      warnings: snapshot.warnings ?? [],
      data: cloneSerializable(snapshot.data),
    };
  }

  // ── Pipeline de données (privé)

  private refreshViewModel(): void {
    this._resolvedData = this.resolveData();
    this.resolvedConfig = this.buildEffectiveConfig();
    this._columnMap = new Map((this.resolvedConfig.columns || []).map(c => [c.key, c]));

    if (!this._initialSlicePanelCollapsedApplied) {
      this._slicePanelCollapsed = this.resolvedConfig.slicePanelCollapsed === true;
      this._initialSlicePanelCollapsedApplied = true;
    }

    // ── Initialiser le gestionnaire de préférences si l'option est activée
    const prefsId = this.resolvedConfig.preferences?.enabled
      ? this.resolvedConfig.preferences.tableId
      : null;
    const currentId = prefsId ?? null;
    // Préférences à appliquer après _organizer.update() (quand activeFields est déjà peuplé)
    let pendingPrefs: import('../jquery-table.model').SavedTableConfig | null = null;
    if (currentId && this._preferencesManager?.key !== ('jqt_prefs_' + currentId)) {
      this._preferencesManager = new TablePreferencesManager(currentId);
      this._hasSavedConfig = this._preferencesManager.hasSaved();
      pendingPrefs = this._preferencesManager.load();
    } else if (!currentId) {
      this._preferencesManager = null;
      this._hasSavedConfig = false;
    }

    // Délègue à la facade : mise à jour de l'état View (colonnes, groupBy meta, sliceBy meta)
    this._organizer.update({
      config: this._organizerViewConfig(),
      fields: this.resolvedConfig.columns ?? [],
      sliceConfigs: this.resolvedConfig.slices ?? [],
      defaultGroupBy: this.resolvedConfig.defaultGroupBy,
      noneLabel: this.i18n.viewNoneSelected,
    });

    if (!pendingPrefs && !this._defaultGroupByApplied && !this._organizer.groupBy.userCustomized && this._organizer.groupBy.activeKey != null) {
      this._defaultGroupByApplied = true;
      this._groupBy.setDefaultCollapsed(true);
      this._groupBy.reset();
      this._groupBy.groupPageSize = this.resolveDefaultGroupPageSize();
      this.groupByChange.emit(this._organizer.groupBy.activeKey);
    }

    // Synchronise la propriété stable (évite NG0100 — la facade est source de vérité)
    this.activeFields = this._organizer.fields.activeFields;

    this.renderedColumns = this.activeFields.map(c => c.key);
    this.emitColumnsChangeIfNeeded();

    this.pageSize = this.paginator?.pageSize || this.resolvePageSize();
    this.pageSizeOptions = this.resolvePageSizeOptions();
    this.pageSizeOptionsGroupBy = this.resolvePageSizeOptionsGroupBy();
    if (this.groupPageSize !== 0 && !this.pageSizeOptionsGroupBy.includes(this.groupPageSize)) {
      this.groupPageSize = this.resolveDefaultGroupPageSize();
    }

    this.attachPaginator();
    this.attachSort();

    // Réinitialise _staticSliceHiddenKeys seulement si les clés hidden de la config ont vraiment changé
    // ET qu'il n'y a pas de préférences sauvegardées (qui géreront hiddenSliceKeys elles-mêmes).
    const newConfigHidden = new Set<string>(
      (this.resolvedConfig.slices ?? []).filter(s => s.hidden && s.columnKey).map(s => s.columnKey!)
    );
    if (!TableComponent._setsEqual(newConfigHidden, this._configHiddenKeys)) {
      this._configHiddenKeys = newConfigHidden;
      // N'écraser _staticSliceHiddenKeys que si on n'est PAS en train d'appliquer des prefs
      // (pendingPrefs les gèrera lui-même via _applyPreferences → hiddenSliceKeys)
      if (!pendingPrefs) {
        this._staticSliceHiddenKeys = new Set(newConfigHidden);
        this._organizer.updateHiddenStaticKeys(this._staticSliceHiddenKeys);
      }
    }

    // Applique les préférences ICI, APRÈS _organizer.update() ET après _configHiddenKeys mis à jour,
    // mais avant _computeSliceConfigs() pour que hiddenSliceKeys soit déjà restauré.
    if (pendingPrefs) {
      this._applyPreferences(pendingPrefs);
      this.activeFields = this._organizer.fields.activeFields;
      this.renderedColumns = this.activeFields.map(c => c.key);
      this.emitColumnsChangeIfNeeded();
    }

    // La colonne épinglée reste toujours en première position (après restauration des préférences)
    this._applyPinnedOrder();
    this.activeFields = this._organizer.fields.activeFields;
    this.renderedColumns = this.activeFields.map(c => c.key);
    this.emitColumnsChangeIfNeeded();

    // Propriétés stables pour les bindings du template
    // On recalcule _sliceConfigs en reflétant l'état courant des slices cachées,
    // pour que SlicePanelComponent.ngOnInit reçoive la bonne valeur de `hidden`
    // même quand le composant est créé pour la 1ère fois après un toggle.
    this._setSliceConfigs(this._computeSliceConfigs());
    this._sliceColumns = this.resolvedConfig.columns ?? [];
    this._sliceData = this._resolvedData;
    this._sliceShowToggle = this.resolvedConfig.enableSliceToggle !== false;
    this._recomputeShowSlicePanel();
    if (!this._activeSort.active && this.resolvedConfig.defaultSort) {
      this._matSortActive = this.resolvedConfig.defaultSort.active;
      this._matSortDirection = this.resolvedConfig.defaultSort.direction;
    }
    this._buildSliceByMenuItems();

    this._requestLazyColumns();
    this._scheduleRender();
  }

  /** Retourne uniquement les slices visibles (non cachées par _staticSliceHiddenKeys).
   * Le SlicePanelComponent affiche tout ce qu'il reçoit — c'est ici que se fait le filtrage. */
  private _computeSliceConfigs(): SliceConfig<T>[] {
    return (this.resolvedConfig.slices ?? []).filter(
      s => !s.columnKey || !this._staticSliceHiddenKeys.has(s.columnKey)
    );
  }

  private static _setsEqual(a: Set<string>, b: Set<string>): boolean {
    if (a.size !== b.size) return false;
    for (const v of a) if (!b.has(v)) return false;
    return true;
  }

  private _buildSliceByMenuItems(): void {
    const staticSliceMap = new Map(this._staticSlicesForMenu.map(s => [s.key, s]));
    const dynamicSliceSet = new Set(this._allDynamicSliceColumns.map(c => c.key));
    const seen = new Set<string>();
    const items: Array<{ isStatic: boolean; key: string; title: string; icon?: string; iconFontSet?: OrganizerIconFontSet; iconSvg?: string; col?: TableColumnProvider<T> }> = [];
    for (const col of this.resolvedConfig.columns ?? []) {
      if (seen.has(col.key)) continue;
      if (staticSliceMap.has(col.key)) {
        const s = staticSliceMap.get(col.key)!;
        items.push({ isStatic: true, key: s.key, title: s.title, icon: s.icon, iconFontSet: s.iconFontSet, iconSvg: s.iconSvg });
        seen.add(col.key);
      } else if (dynamicSliceSet.has(col.key)) {
        items.push({ isStatic: false, key: col.key, title: this.colLabel(col), icon: col.icon, iconFontSet: col.iconFontSet, iconSvg: col.iconSvg, col });
        seen.add(col.key);
      }
    }
    for (const s of this._staticSlicesForMenu) {
      if (!seen.has(s.key)) {
        items.push({ isStatic: true, key: s.key, title: s.title, icon: s.icon, iconFontSet: s.iconFontSet, iconSvg: s.iconSvg });
      }
    }
    this._sliceByMenuItems = items;
    this._invalidateOrganizerConfig(); // les slices ont changé
  }

  get sliceByMenuItems() { return this._sliceByMenuItems; }

  onSliceMenuItemClick(item: { isStatic: boolean; key: string; col?: TableColumnProvider<T> }): void {
    if (item.isStatic) {
      this.toggleStaticSlice(item.key);
    } else if (item.col) {
      this.toggleDynamicSlice(item.col);
    }
  }

  isSliceMenuItemActive(item: { isStatic: boolean; key: string }): boolean {
    return item.isStatic ? this.isStaticSliceVisible(item.key) : this.isDynamicSliceActive(item.key);
  }

  private _scheduleRender(): void {
    if (this._pendingRender !== null) {
      clearTimeout(this._pendingRender);
      this._pendingRender = null;
    }
    this._ngZone.runOutsideAngular(() => {
      this._pendingRender = setTimeout(() => {
        this._pendingRender = null;
        this._ngZone.run(() => this._executeRender());
      }, 0);
    });
  }

  private _executeRender(): void {
    const categoryRows = this.getCategoryFilteredData();
    if (this.activeGroupByKey) {
      // En mode groupBy, projectRows gère tout le tri internement — pas de sort global inutile
      this._allFilteredRows = categoryRows;
    } else {
      this._allFilteredRows = this._sortRows(categoryRows, this._effectiveSort());
    }

    // Mettre à jour le paginator avec le nouveau total
    if (this.paginator) {
      const savedIndex = this._preservePageIndex ?? this.paginator.pageIndex;
      const maxPage = Math.max(0, Math.ceil(this._allFilteredRows.length / this.pageSize) - 1);
      this.paginator.length = this._allFilteredRows.length;
      this.paginator.pageIndex = Math.min(savedIndex, maxPage);
      this._preservePageIndex = null;
    }

    this._projectCurrentPage();
    // detectChanges() au lieu de markForCheck() : met à jour uniquement CE composant
    // sans déclencher un cycle CD global qui provoquerait NG0100 dans les parents.
    this._cdr.detectChanges();
  }

  private _projectCurrentPage(): void {
    if (this.activeGroupByKey) {
      this.tableDataSource.data = this.projectRows(this._allFilteredRows);
      return;
    }

    const pageIndex = this.paginator?.pageIndex ?? 0;
    const start = pageIndex * this.pageSize;
    const pageRows = this._allFilteredRows.slice(start, start + this.pageSize);

    const projected: any[] = [];
    pageRows.forEach((row, i) => {
      const idx = start + i;
      const p: any = { [ROW_RAW_KEY]: row, [ROW_INDEX_KEY]: idx };
      this.activeFields.forEach((col) => {
        p[col.key] = this.resolveCellValue(col, row, idx);
      });
      projected.push(p);
    });
    this.tableDataSource.data = projected;
  }

  private buildEffectiveConfig(): TableProvider<T> {
    const config = this.config || {};
    const rows = this._resolvedData;

    const columns = this._normalizeColumns(
      config.columns ||
      this.columnsConfig ||
      this.resolveColumnsFromCompat(rows),
    );

    // Mode HTML : [view] prend le dessus sur config.view si fourni (Phase 3).
    const view = this.view ?? config.view;

    const autoTableId = config.preferences?.tableId || hashColumnKeys((columns || []).map(c => c.key));
    const exportConfig: TableExportConfig<T> = {
      enabled: true,
      filename: autoTableId,
      ...config.export,
    };

    const prefsConfig: TablePreferencesConfig = {
      enabled: true,
      tableId: autoTableId,
      ...config.preferences,
    };

    return {
      ...config,
      columns,
      view,
      slices: config.slices || [],
      enableSliceToggle: config.enableSliceToggle ?? true,
      export: exportConfig,
      preferences: prefsConfig,
    };
  }

  /** Une colonne lazy est forcément optionnelle : `optional` est implicite, et `optional: false` est refusé. */
  private _normalizeColumns(columns: TableColumnProvider<T>[]): TableColumnProvider<T>[] {
    if (columns === this._columnsSource) return this._columnsNormalized!;
    columns.forEach(column => this._assertUnnamedColumnIsRequired(column));
    const normalized = columns.map(column => this._withImpliedOptional(column));
    const result = normalized.some((column, index) => column !== columns[index]) ? normalized : columns;
    this._columnsSource = columns;
    this._columnsNormalized = result;
    return result;
  }

  /** Une colonne sans `header` ne peut être ni optionnelle ni lazy : elle ne pourrait plus être activée depuis l'UI. */
  private _assertUnnamedColumnIsRequired(column: TableColumnProvider<T>): void {
    if (column.header || !(column.optional || column.lazy)) return;
    throw new Error(
      `[jquery-table] La colonne '${column.key}' n'a pas de header : elle doit être affichée par défaut. `
      + 'optional et lazy sont refusés pour une colonne sans header, car elle ne pourrait plus être activée depuis le menu Champs.',
    );
  }

  private _withImpliedOptional(column: TableColumnProvider<T>): TableColumnProvider<T> {
    if (!column.lazy || column.optional) return column;
    if ((column as { optional?: boolean }).optional === false) {
      throw new Error(
        `[jquery-table] La colonne '${column.key}' est lazy : elle est forcément optionnelle (optional: true est implicite). `
        + 'optional: false la ferait demander dès le premier rendu, soit une requête de plus pour rien. '
        + 'Retirez optional: false, ou lazy: true si la colonne doit toujours être affichée.',
      );
    }
    let implied = this._optionalLazyColumns.get(column);
    if (!implied) {
      implied = { ...column, optional: true };
      this._optionalLazyColumns.set(column, implied);
    }
    return implied;
  }

  private applyConfigSearchReset(): void {
    const clearToken = this.resolvedConfig.clearSearchInput;
    const shouldClear = !!clearToken && clearToken !== this._lastConfigClearSearchInput;

    this._lastConfigClearSearchInput = clearToken;

    if (!shouldClear) {
      return;
    }

    this.searchQuery = '';
    this.onSearchChange();
  }

  private applyInitialSearchQuery(isFirstConfigChange = false): void {
    const initialQuery = this.resolvedConfig.search?.initialQuery;
    if (initialQuery === this._lastInitialSearchQuery
      && (this._initialSearchQueryApplied || !isFirstConfigChange)) {
      return;
    }

    this._lastInitialSearchQuery = initialQuery;
    this._initialSearchQueryApplied = true;
    const next = initialQuery ?? '';
    const changed = this.searchQuery !== next;
    this.searchQuery = next;
    if (changed) this.onSearchChange();
    else this._runSearch();
  }

  private resolveData(): T[] {
    if (this._loaderRows) {
      return this._loaderRows;
    }

    if (Array.isArray(this.data)) {
      return this.data;
    }

    if (Array.isArray(this.dataSource)) {
      return this.dataSource;
    }

    if (this.dataSource && Array.isArray((this.dataSource as any).data)) {
      return (this.dataSource as any).data;
    }

    return [];
  }

  private resolveColumnsFromCompat(rows: T[]): TableColumnProvider<T>[] {
    if (this.displayedColumns?.length) {
      return this.displayedColumns.map((key) => ({
        key,
        header: this.columnLabels?.[key] || humanizeKey(key),
      }));
    }

    const firstRow = rows[0] as any;
    if (!firstRow || typeof firstRow !== 'object') {
      return [];
    }

    return Object.keys(firstRow).map((key) => ({
      key,
      header: this.columnLabels?.[key] || humanizeKey(key),
    }));
  }

  private getCategoryFilteredData(): T[] {
    const data = this._resolvedData;

    const filtered = data.filter(this.activeSliceFilter);
    this._searchBaseCount = filtered.length;

    const terms = this._activeSearchTerms();
    if (!terms.length) return filtered;
    const searchCols = this._searchedColumns();
    const foldedValue = (col: TableColumnProvider<T>, row: T): string | null => {
      if (col.lazy && this._lazyColumnStatus.get(col.key) !== 'loaded') return null;
      const value = this.getDisplayValueForSearch(col, row);
      return value == null ? '' : foldText(String(value));
    };
    return filtered.filter(row => matchesSearch(
      terms,
      () => searchCols.map(col => foldedValue(col, row)),
      key => {
        const col = this._columnMap.get(key);
        return col ? foldedValue(col, row) : null;
      },
    ));
  }

  /** Colonnes visées par les critères globaux : `search.searchColumns` si défini, sinon toutes. */
  private _searchedColumns(): TableColumnProvider<T>[] {
    const restrictedKeys = this.resolvedConfig.search?.searchColumns;
    const all = [...this._columnMap.values()];
    return restrictedKeys?.length ? all.filter(col => restrictedKeys.includes(col.key)) : all;
  }

  /** Critères de la saisie courante (mis en cache tant que la saisie et les colonnes ne changent pas). */
  private _activeSearchTerms(): SearchTerm[] {
    const query = this.searchQuery?.trim() ?? '';
    if (!query) return [];
    const cache = this._searchTermsCache;
    if (cache?.query === query && cache.columns === this._columnMap) return cache.terms;
    const terms = parseSearchQuery(query, buildColumnLookup(this._columnMap.values()), [this.i18n.cellEmpty, ...(this.i18n.searchEmptyAliases ?? [])]);
    this._searchTermsCache = { query, columns: this._columnMap, terms };
    return terms;
  }

  /** Nombre de lignes avant la recherche texte (après les filtres de slice) : le dénominateur du compteur « n / total ». */
  get searchBaseCount(): number { return this._searchBaseCount; }

  get hasSearchQuery(): boolean { return !!this.searchQuery?.trim(); }

  /** Vrai quand la recherche, et elle seule, vide le tableau : on propose alors de l'effacer. */
  get isNoSearchResult(): boolean { return this.isEmpty && this.hasSearchQuery && this._searchBaseCount > 0; }

  /**
   * Libellés des colonnes lazy encore non chargées parmi celles que la recherche vise : leurs valeurs sont inconnues,
   * la recherche ne peut donc pas les trouver. La référence retournée est stable tant que la liste ne change pas.
   */
  get searchPendingLazyColumns(): string[] {
    const keys = new Set<string>();
    if (this.hasSearchQuery) {
      this._searchedColumns().forEach(col => keys.add(col.key));
      this._activeSearchTerms().forEach(term => term.columnKey && keys.add(term.columnKey));
    }
    const pending = [...keys]
      .map(key => this._columnMap.get(key))
      .filter((col): col is TableColumnProvider<T> => !!col?.lazy && this._lazyColumnStatus.get(col.key) !== 'loaded')
      .map(col => col.header ?? col.key);
    const signature = pending.join('\u0000');
    if (signature !== this._pendingLazySignature) {
      this._pendingLazySignature = signature;
      this._pendingLazyColumns = pending;
    }
    return this._pendingLazyColumns;
  }

  clearSearch(): void {
    this.searchQuery = '';
    this.onSearchChange();
  }

  /** Surbrillance discrète des termes trouvés, repostée à chaque changement du body (pagination, tri, chargement lazy...). */
  private _observeBodyForHighlight(scroller: HTMLElement): void {
    if (!getSearchHighlight() || typeof MutationObserver === 'undefined') return;
    this._ngZone.runOutsideAngular(() => {
      this._bodyMutationObserver = new MutationObserver(() => this._scheduleHighlight());
      this._bodyMutationObserver.observe(scroller, { childList: true, subtree: true, characterData: true });
    });
  }

  private _scheduleHighlight(): void {
    if (this._highlightFrame !== null || this._destroyed) return;
    this._ngZone.runOutsideAngular(() => {
      this._highlightFrame = requestAnimationFrame(() => {
        this._highlightFrame = null;
        this._applyHighlight();
      });
    });
  }

  private _clearHighlight(): void {
    const registry = getSearchHighlight();
    this._highlightRanges.forEach(range => registry?.delete(range));
    this._highlightRanges = [];
  }

  private _applyHighlight(): void {
    this._clearHighlight();
    const registry = getSearchHighlight();
    const scroller = this.tableBodyScrollRef?.nativeElement;
    const terms = this._activeSearchTerms().filter(term => !term.exclude);
    if (!registry || !scroller || !terms.length) return;

    const globalNeedles = terms.filter(term => term.columnKey === null).map(term => term.text);
    const globalEmpty = terms.some(term => term.columnKey === null && term.empty);
    const emptyLabel = foldText(this.i18n.cellEmpty);
    const keyByClass = new Map([...this._columnMap.keys()].map(key => [`mat-column-${key.replaceAll(/[^a-z0-9_-]/gi, '-')}`, key]));
    const ranges: Range[] = [];
    scroller.querySelectorAll<HTMLElement>('td.mat-mdc-cell:not(.group-header-cell)').forEach(cell => {
      const className = Array.from(cell.classList).find(name => keyByClass.has(name));
      const columnKey = className ? keyByClass.get(className) : undefined;
      const columnTerms = terms.filter(term => term.columnKey !== null && term.columnKey === columnKey);
      const needles = [...globalNeedles, ...columnTerms.map(term => term.text)];
      // Une cellule vide affiche le libellé « N/A » : il est surligné quand un critère « vide » la vise.
      if ((globalEmpty || columnTerms.some(term => term.empty)) && cell.querySelector('.cell-empty')) needles.push(emptyLabel);
      if (!needles.length) return;
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const [start, end] of findMatchRanges(node.nodeValue ?? '', needles)) {
          const range = new Range();
          range.setStart(node, start);
          range.setEnd(node, end);
          registry.add(range);
          ranges.push(range);
        }
      }
    });
    this._highlightRanges = ranges;
  }

  private projectRows(rows: T[]): any[] {
    const groupKey = this.activeGroupByKey;

    if (!groupKey) {
      const result: any[] = [];
      rows.forEach((row, index) => {
        const projected: any = { [ROW_RAW_KEY]: row, [ROW_INDEX_KEY]: index };
        this.activeFields.forEach((col) => {
          projected[col.key] = this.resolveCellValue(col, row, index);
        });
        result.push(projected);
      });
      return result;
    }

    const groupColDef = this._columnMap.get(groupKey);
    const groupLazyStatus = groupColDef?.lazy ? (this._lazyColumnStatus.get(groupKey) ?? 'idle') : 'loaded';

    if (groupLazyStatus !== 'loaded') {
      this._totalFilteredCount = rows.length;
      const key = groupLazyStatus === 'error' ? GROUP_KEY_LAZY_ERROR : GROUP_KEY_LAZY_LOADING;
      return [{ [GROUP_HEADER_MARKER]: true, [ROW_GROUP_KEY]: key, [ROW_GROUP_COUNT]: rows.length, [ROW_GROUP_PAGE]: 0, [ROW_GROUP_PAGE_COUNT]: 1 }];
    }

    const effectiveSort = this._effectiveSort();
    const cache = this._groupMembers(rows, groupKey);
    this._totalFilteredCount = rows.length;

    // Protection contre les jeux de données à trop haute cardinalité
    if (cache.members.size > TableComponent.MAX_GROUP_COUNT) {
      return [{ [GROUP_HEADER_MARKER]: true, [ROW_GROUP_KEY]: GROUP_KEY_TOO_MANY, [ROW_GROUP_COUNT]: cache.members.size, [ROW_GROUP_PAGE]: 0, [ROW_GROUP_PAGE_COUNT]: 1 }];
    }

    const sortColumn = effectiveSort.active ? this._columnMap.get(effectiveSort.active) : undefined;
    if (cache.sortActive !== effectiveSort.active || cache.sortDir !== effectiveSort.direction || cache.sortColumn !== sortColumn) {
      cache.sorted = new Map();
      cache.sortActive = effectiveSort.active;
      cache.sortDir = effectiveSort.direction;
      cache.sortColumn = sortColumn;
    }

    const pageSize = this.groupPageSize;
    const result: any[] = [];

    this._groupOrder(cache).forEach((groupValue) => {
      const totalCount = cache.members.get(groupValue)!.length;
      const currentPage = pageSize === 0 ? 0 : this._groupBy.getPage(groupValue);
      const pageCount = pageSize === 0 ? 1 : Math.max(1, Math.ceil(totalCount / pageSize));
      const collapsed = this.isGroupCollapsed(groupValue);

      result.push({ [GROUP_HEADER_MARKER]: true, [ROW_GROUP_KEY]: groupValue, [ROW_GROUP_COUNT]: totalCount, [ROW_GROUP_PAGE]: currentPage, [ROW_GROUP_PAGE_COUNT]: pageCount });

      if (!collapsed) {
        const start = pageSize === 0 ? 0 : currentPage * pageSize;
        const end = pageSize === 0 ? totalCount : Math.min(start + pageSize, totalCount);
        this._sortedGroupMembers(cache, groupValue, effectiveSort).slice(start, end).forEach((idx) => {
          const row = rows[idx];
          const projected: any = { [ROW_RAW_KEY]: row, [ROW_INDEX_KEY]: idx, [ROW_GROUP_KEY]: groupValue };
          this.activeFields.forEach((col) => {
            projected[col.key] = this.resolveCellValue(col, row, idx);
          });
          result.push(projected);
        });
      }
    });

    return result;
  }

  private _effectiveSort(): TableSortState {
    return this._activeSort.active && this._activeSort.direction
      ? this._activeSort
      : this.resolvedConfig.defaultSort ?? { active: '', direction: '' as const };
  }

  private static _sameRows<R>(left: R[], right: R[]): boolean {
    if (left === right) return true;
    if (left.length !== right.length) return false;
    for (let i = 0; i < left.length; i++) {
      if (left[i] !== right[i]) return false;
    }
    return true;
  }

  /** Répartit les lignes par groupe en un seul passage ; le résultat est réutilisé tant que les lignes et la colonne de groupe ne changent pas. */
  private _groupMembers(rows: T[], groupKey: string): GroupByCache<T> {
    const groupColumn = this._columnMap.get(groupKey);
    const cached = this._groupCache;
    if (cached && cached.key === groupKey && cached.groupColumn === groupColumn
      && cached.lazyStatus === this._lazyColumnStatus && TableComponent._sameRows(cached.rows, rows)) {
      return cached;
    }

    const members = new Map<string, number[]>();
    for (let i = 0; i < rows.length; i++) {
      const value = this._groupLabelOf(groupColumn, groupKey, rows[i]);
      const list = members.get(value);
      if (list) list.push(i);
      else members.set(value, [i]);
    }
    return this._groupCache = {
      rows, key: groupKey, groupColumn, lazyStatus: this._lazyColumnStatus, members,
      order: null, orderBy: 'key', orderDir: 'asc',
      sorted: new Map(), sortActive: '', sortDir: '', sortColumn: undefined,
    };
  }

  /** Libellé de groupe : la valeur affichée dans la cellule, pas la valeur de tri (un timestamp par exemple). */
  private _groupLabelOf(column: TableColumnProvider<T> | undefined, groupKey: string, row: T): string {
    const raw = column?.value ? column.value(row, 0) : (row as any)?.[groupKey];
    return String(normalizeCellValue(raw));
  }

  /** Seules les clés distinctes sont triées, jamais les lignes. */
  private _groupOrder(cache: GroupByCache<T>): string[] {
    const by = this._groupBy.groupSortBy;
    const dir = this._groupBy.groupSortOrder;
    if (cache.order && cache.orderBy === by && cache.orderDir === dir) return cache.order;

    const sign = dir === 'desc' ? -1 : 1;
    const collator = TableComponent._collator;
    const keys = [...cache.members.keys()];
    if (by === 'count') {
      keys.sort((a, b) => sign * (cache.members.get(a)!.length - cache.members.get(b)!.length) || collator.compare(a, b));
    } else {
      keys.sort((a, b) => sign * collator.compare(a, b));
    }
    cache.order = keys;
    cache.orderBy = by;
    cache.orderDir = dir;
    return keys;
  }

  private _sortedGroupMembers(cache: GroupByCache<T>, groupValue: string, sort: TableSortState): number[] {
    const members = cache.members.get(groupValue)!;
    if (!sort.active || !sort.direction) return members;
    let sorted = cache.sorted.get(groupValue);
    if (!sorted) {
      const order = this._sortedOrder(members.length, i => this.getLazyAwareValue(sort.active, cache.rows[members[i]]), sort);
      sorted = order.map(i => members[i]);
      cache.sorted.set(groupValue, sorted);
    }
    return sorted;
  }

  private _sortRows(rows: T[], sort: TableSortState): T[] {
    if (!sort.active || !sort.direction) return rows;
    return this._sortedOrder(rows.length, i => this.getLazyAwareValue(sort.active, rows[i]), sort).map(i => rows[i]);
  }

  /** Ordre de tri (positions) : la valeur de chaque élément n'est lue qu'une fois, pas à chaque comparaison. */
  private _sortedOrder(length: number, valueAt: (position: number) => unknown, sort: TableSortState): number[] {
    const values = new Array<unknown>(length);
    for (let i = 0; i < length; i++) {
      const value = valueAt(i);
      values[i] = typeof value === 'number' || value instanceof Date ? value : this._normalizeSortValue(value);
    }
    const sign = sort.direction === 'desc' ? -1 : 1;
    const order = Array.from({ length }, (_, i) => i);
    return order.sort((a, b) => sign * this._compareSortValues(values[a], values[b]));
  }

  private static readonly _collator = new Intl.Collator('fr', { sensitivity: 'accent', numeric: true });

  private _compareSortValues(left: unknown, right: unknown): number {
    if (typeof left === 'number' && typeof right === 'number') {
      if (left < right) return -1;
      if (left > right) return 1;
      return 0;
    }
    if (left instanceof Date && right instanceof Date) {
      return Math.sign(left.getTime() - right.getTime()) || 0;
    }

    return TableComponent._collator.compare(this._normalizeSortValue(left), this._normalizeSortValue(right));
  }

  private _normalizeSortValue(value: any): string {
    return value == null ? '' : String(value);
  }

  /**
   * Retourne la valeur telle qu'elle est affichée dans la cellule, en suivant exactement
   * le même chemin que resolveCellValue — utilisée pour la recherche plein-texte.
   * Ne passe pas par sortValue (valeur brute de tri) contrairement à getLazyAwareValue.
   */
  private getDisplayValueForSearch(col: TableColumnProvider<T>, row: T): any {
    if (col.lazy && this._lazyColumnStatus.get(col.key) !== 'loaded') return null;
    if (col.searchValue) {
      return col.searchValue(row, 0);
    }
    const rawValue = col.value ? col.value(row, 0) : (row as any)?.[col.key];
    return normalizeCellValue(rawValue);
  }

  private getLazyAwareValue(columnKey: string, row: T): any {
    const colDef = this._columnMap.get(columnKey);
    if (colDef?.lazy && this._lazyColumnStatus.get(columnKey) !== 'loaded') {
      return null;
    }
    if (colDef?.sortValue) {
      return this._toSortInput(colDef.sortValue(row, 0));
    }
    if (colDef?.value) {
      return this._toSortInput(colDef.value(row, 0));
    }
    return (row as any)[columnKey];
  }

  /** Les nombres et les dates gardent leur type pour un tri correct ; le reste est normalisé en texte. */
  private _toSortInput(value: unknown): unknown {
    return typeof value === 'number' || value instanceof Date ? value : normalizeCellValue(value);
  }

  /** Les statuts de chargement lazy ne doivent jamais apparaître dans un fichier exporté. */
  private _resolveExportValue(col: TableColumnProvider<T>, row: T, index: number): any {
    const value = this.resolveCellValue(col, row, index);
    return value === LAZY_LOADING_VALUE || value === LAZY_ERROR_VALUE ? '' : value;
  }

  private resolveCellValue(col: TableColumnProvider<T>, row: T, index: number): any {
    if (col.lazy) {
      const status = this._lazyColumnStatus.get(col.key);
      if (status === 'loading') return LAZY_LOADING_VALUE;
      if (status === 'error') return LAZY_ERROR_VALUE;
      if (!status) return '';
    }
    const valueProvider = col.value;
    const rawValue = valueProvider ? valueProvider(row, index) : (row as any)?.[col.key];
    return normalizeCellValue(rawValue);
  }

  private resolvePageSize(): number {
    return Math.max(1, this._userPageSize || this.resolvedConfig.pagination?.pageSize || this.pageSize || 5);
  }

  private resolvePageSizeOptions(): number[] {
    const options = this.resolvedConfig.pagination?.pageSizeOptions || [5, 10, 20];
    const unique = [...new Set(options.filter((value) => value > 0))];

    if (!unique.includes(this.pageSize)) {
      unique.push(this.pageSize);
    }

    return unique.sort((a, b) => a - b);
  }

  private resolvePageSizeOptionsGroupBy(): number[] {
    const options = this.resolvedConfig.pagination?.pageSizeOptionsGroupBy || this.resolvedConfig.pagination?.pageSizeOptions || [5, 10, 20];
    const unique = [...new Set(options.filter((v) => v > 0))];
    if (this.groupPageSize > 0 && !unique.includes(this.groupPageSize)) {
      unique.push(this.groupPageSize);
    }
    return unique.sort((a, b) => a - b);
  }

  private resolveDefaultGroupPageSize(): number {
    const cfg = this.resolvedConfig;
    const options = cfg.pagination?.pageSizeOptionsGroupBy || cfg.pagination?.pageSizeOptions;
    if (options?.length) return options[0];
    return cfg.pagination?.pageSize || 5;
  }

  private uniqueColumnsByKey(columns: TableColumnProvider<T>[]): TableColumnProvider<T>[] {
    const seen = new Set<string>();
    return columns.filter((column) => {
      if (seen.has(column.key)) {
        return false;
      }
      seen.add(column.key);
      return true;
    });
  }

  private attachPaginator(): void {
    if (!this.showPagination) {
      this.tableDataSource.paginator = null;
      return;
    }
    if (!this.paginator) return;

    this.tableDataSource.paginator = null;
    this.paginator.pageSize = this.pageSize;

    if (this._paginatorSubscribed !== this.paginator) {
      this._paginatorSubscribed = this.paginator;
      this.paginator.page.pipe(takeUntil(this._destroy$)).subscribe(() => {
        this.pageSize = this.paginator!.pageSize;
        this._userPageSize = this.pageSize;
        this.pageChange.emit({ pageIndex: this.paginator!.pageIndex, pageSize: this.paginator!.pageSize });
        if (this._pendingRender !== null) return;
        this._projectCurrentPage();
        this._cdr.markForCheck();
      });
    }
  }

  private attachSort(): void {
    if (!this.sort) return;

    this.tableDataSource.sort = null as any;

    if (this._sortSubscribed !== this.sort) {
      this._sortSubscribed = this.sort;
      this.sort.sortChange.pipe(takeUntil(this._destroy$)).subscribe(() => {
        this._setSortState(this.sort.active, this.sort.direction);
        this.sortChange.emit({ active: this.sort.active, direction: this.sort.direction });
        this._scheduleRender();
      });
    }
  }

  /**
   * Met à jour le tri courant et les bindings MatSort. Les bindings restent alignés sur le tri réel,
   * donc un changement déclenche le rafraîchissement des flèches d'en-tête. N'émet pas sortChange.
   */
  private _setSortState(active: string, direction: 'asc' | 'desc' | ''): void {
    this._activeSort = { active, direction };
    this._matSortActive = active;
    this._matSortDirection = direction;
  }
}

function serializableColumn<T>(column: TableColumnProvider<T>): Record<string, unknown> {
  return {
    key: column.key,
    header: column.header,
    icon: column.icon,
    iconFontSet: column.iconFontSet,
    iconSvg: column.iconSvg,
    removable: column.removable,
    optional: column.optional,
    width: column.width,
    groupable: column.groupable,
    sliceable: column.sliceable,
    lazy: !!column.lazy,
  };
}
