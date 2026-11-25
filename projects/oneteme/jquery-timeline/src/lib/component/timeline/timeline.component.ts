import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, HostBinding,
  HostListener, inject, Input, NgZone, OnChanges, OnDestroy, Output, SimpleChanges, ViewChild, ViewEncapsulation,
} from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { FullscreenManager, mergeDeep } from '@oneteme/jquery-core';
import { OrganizerButtonEvent, OrganizerConfig, OrganizerState } from '@oneteme/jquery-organizer';
import { DataSet } from 'vis-data';
import { DataGroup, DataItem, Timeline, TimelineOptions } from 'vis-timeline';
import {
  TimelineGroupByDef, TimelineId, TimelineItemEvent, TimelineProvider, TimelineRangeEvent,
} from '../../model/jquery-timeline.model';
import { mapTimelineItems } from '../../service/timeline-mapper';
import { buildGroupsFromItems, buildTimelineGroups } from '../../service/timeline-groups';
import {
  DEFAULT_WINDOWING_PADDING, filterItemsByRange, isWindowingActive,
} from '../../service/timeline-windowing';
import { filterGroupsByItems, filterItemsByQuery, normalizeSearchQuery } from '../../service/timeline-search';
import { buildLegendChips, filterItemsByLegend, TimelineLegendChip } from '../../service/timeline-legend';
import { TimelineOrganizerButtonComponent } from '../organizer-button/organizer-button.component';
import { JQTL_I18N, JqtlI18n, resolveTimelineI18n } from '../../jqtl-i18n.token';
import { buildTimelineCsv, downloadCsv } from '../../service/timeline-export';
import { TimelinePreferencesManager } from '../../service/timeline-preferences';

const DEFAULT_OPTIONS: TimelineOptions = {
  tooltip: { followMouse: true },
};
const DEFAULT_SEARCH_DEBOUNCE_MS = 200;
const STATUS_MESSAGE_MS = 4000;

@Component({
  selector: 'jquery-timeline',
  standalone: true,
  imports: [NgIf, NgFor, TimelineOrganizerButtonComponent],
  templateUrl: './timeline.component.html',
  styleUrls: ['./timeline.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
})
export class TimelineComponent<T = any> implements AfterViewInit, OnChanges, OnDestroy {
  @Input({ required: true }) config!: TimelineProvider<T>;
  @Input() data: T[] | null | undefined = [];

  @Output() itemClick = new EventEmitter<TimelineItemEvent<T>>();
  @Output() itemDoubleClick = new EventEmitter<TimelineItemEvent<T>>();
  @Output() rangeChange = new EventEmitter<TimelineRangeEvent>();
  /** Requête de recherche appliquée (après debounce). */
  @Output() searchChange = new EventEmitter<string>();
  /** Types masqués dans la légende (après chaque clic sur une chip). */
  @Output() legendChange = new EventEmitter<string[]>();
  /** Regroupement actif de l'Organizer (clé, ou `null` s'il est désactivé). */
  @Output() groupByChange = new EventEmitter<string | null>();
  /** Émis une fois l'instance vis-timeline créée : permet d'accéder à l'API native. */
  @Output() timelineReady = new EventEmitter<Timeline>();

  @HostBinding('class.visual-fullscreen') isFullscreen = false;
  @ViewChild('host', { static: true }) private host!: ElementRef<HTMLElement>;

  /** Saisie en cours dans la barre de recherche. */
  searchQuery = '';
  /** Nombre d'items correspondant à la recherche. */
  matchedCount = 0;
  /** Chips de la légende. */
  legendChips: TimelineLegendChip[] = [];
  /** Configuration et état du bouton Organizer (recalculés à chaque changement, pas à chaque détection). */
  organizerConfig: OrganizerConfig = {};
  organizerState: OrganizerState = {};
  /** Message transitoire (enregistrement / réinitialisation des préférences). */
  statusMessage: string | null = null;

  private timeline?: Timeline;
  private readonly items = new DataSet<DataItem>();
  private readonly groups = new DataSet<DataGroup>();
  private rows = new Map<TimelineId, T>();
  private types = new Map<TimelineId, string>();
  private hiddenTypes = new Set<string>();
  private lastInitialHidden: string | undefined;
  private groupByKey: string | null = null;
  private lastDefaultGroupBy: string | undefined;
  private preferences: TimelinePreferencesManager | null = null;
  private preferencesId?: string;
  private hasSavedPreferences = false;
  private statusTimer?: ReturnType<typeof setTimeout>;
  private allItems: DataItem[] = [];
  /** Items après légende et recherche : base du windowing. */
  private searchedItems: DataItem[] = [];
  private appliedQuery = '';
  private lastInitialQuery: string | undefined;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private hasGroups = false;
  private groupsBound = false;
  private fitted = false;
  private customTimeIds: TimelineId[] = [];
  private resizeObserver?: ResizeObserver;

  /** Textes de l'interface : défauts français surchargés par `JQTL_I18N`. */
  readonly i18n: JqtlI18n = resolveTimelineI18n(inject(JQTL_I18N, { optional: true }));

  constructor(
    private readonly zone: NgZone,
    private readonly cdr: ChangeDetectorRef,
    private readonly el: ElementRef<HTMLElement>,
  ) {}

  get showSearchBar(): boolean { return this.config?.search?.enabled === true; }
  get showLegend(): boolean { return this.config?.legend?.enabled === true && this.legendChips.length > 0; }
  get showExport(): boolean { return this.config?.export?.enabled === true; }
  get showPreferences(): boolean { return this.config?.preferences?.enabled === true && !!this.config.preferences.id; }
  get showOrganizer(): boolean { return this.config?.organizer?.enabled === true || this.showExport || this.showPreferences; }
  get showToolbar(): boolean { return this.showSearchBar || this.showLegend || this.showOrganizer; }
  get showLegendCounts(): boolean { return this.config?.legend?.showCounts === true; }
  get organizerHideMenuValues(): boolean { return this.config?.organizer?.hideMenuValues === true; }

  trackChip(_: number, chip: TimelineLegendChip): string { return chip.key; }
  get searchPlaceholder(): string { return this.config?.search?.placeholder ?? this.i18n.searchPlaceholder; }

  /** Message d'état vide ; `null` tant que les données ne sont pas fournies ou si au moins un item est affiché. */
  get emptyMessage(): string | null {
    if (this.data == null) return null;
    if (this.allItems.length === 0) return this.config?.labels?.empty ?? this.i18n.emptyState;
    if (this.searchedItems.length === 0) return this.config?.labels?.noResults ?? this.i18n.noResults;
    return null;
  }

  ngAfterViewInit(): void {
    this.applyInitialQuery();
    this.applyInitialHidden();
    this.applyInitialGroupBy();
    this.syncPreferences();
    this.syncData();
    this.syncGroups();
    this.refreshOrganizer();
    this.zone.runOutsideAngular(() => {
      this.timeline = new Timeline(this.host.nativeElement, this.items, this.buildOptions());
      if (this.hasGroups) this.timeline.setGroups(this.groups);
      this.groupsBound = this.hasGroups;
      this.syncCustomTimes();
      this.bindEvents(this.timeline);
      this.observeResize();
    });
    this.fitIfNeeded();
    this.cdr.detectChanges();
    this.timelineReady.emit(this.timeline);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.timeline) return;
    this.zone.runOutsideAngular(() => {
      if (changes['config']) {
        this.applyInitialQuery();
        this.applyInitialHidden();
        this.applyInitialGroupBy();
        this.syncPreferences();
        this.timeline!.setOptions(this.buildOptions());
        this.syncCustomTimes();
      }
      if (changes['config'] || changes['data']) {
        this.refresh();
        this.fitIfNeeded();
      }
    });
  }

  ngOnDestroy(): void {
    clearTimeout(this.searchTimer);
    clearTimeout(this.statusTimer);
    this.resizeObserver?.disconnect();
    this.timeline?.destroy();
    this.timeline = undefined;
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

  /** Masque / affiche les items d'un type de la légende. */
  toggleType(key: string): void {
    this.setHiddenTypes(key, this.hiddenTypes.has(key));
  }

  /** Active ou désactive le regroupement de l'Organizer (`null` : retour aux groupes de la config). */
  setGroupBy(key: string | null): void {
    const known = this.config?.organizer?.groupBy?.some(def => def.key === key) === true;
    const next = known ? key : null;
    if (next === this.groupByKey) return;
    this.groupByKey = next;
    this.refreshAndRender();
    this.groupByChange.emit(next);
  }

  async toggleFullscreen(): Promise<void> {
    await FullscreenManager.toggle(this.el.nativeElement);
    this.onFullscreenChange();
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    const active = FullscreenManager.isActive(this.el.nativeElement);
    if (active === this.isFullscreen) return;
    this.isFullscreen = active;
    this.zone.runOutsideAngular(() => {
      this.timeline?.setOptions(this.buildOptions());
      this.timeline?.redraw();
    });
    this.refreshOrganizer();
    this.cdr.markForCheck();
  }

  onOrganizerViewChange(event: OrganizerButtonEvent): void {
    if (event.type === 'fieldToggled') {
      const visible = new Set(event.state.visibleFields ?? []);
      const hidden = new Set(this.hiddenTypes);
      for (const chip of this.legendChips) {
        if (visible.has(chip.key)) hidden.delete(chip.key);
        else hidden.add(chip.key);
      }
      this.applyHiddenTypes(hidden);
    } else if (event.type === 'groupBySelected') {
      const key = event.state.selectedGroupBy ?? null;
      this.setGroupBy(key === this.groupByKey ? null : key);
    }
  }

  private setHiddenTypes(key: string, visible: boolean): void {
    const hidden = new Set(this.hiddenTypes);
    if (visible) hidden.delete(key);
    else hidden.add(key);
    this.applyHiddenTypes(hidden);
  }

  private applyHiddenTypes(hidden: Set<string>): void {
    this.hiddenTypes = hidden;
    this.refreshAndRender();
    this.legendChange.emit([...this.hiddenTypes]);
  }

  /** Recalcule items, groupes et Organizer hors zone, puis demande un rafraîchissement du template. */
  private refreshAndRender(): void {
    this.zone.runOutsideAngular(() => this.refresh());
    this.cdr.markForCheck();
  }

  private refresh(): void {
    this.syncData();
    this.syncGroups();
    if (this.timeline && this.hasGroups !== this.groupsBound) {
      this.timeline.setGroups(this.hasGroups ? this.groups : (null as unknown as DataSet<DataGroup>));
      this.groupsBound = this.hasGroups;
    }
    this.refreshOrganizer();
  }

  private refreshOrganizer(): void {
    if (!this.showOrganizer) return;
    const organizer = this.config.organizer;
    const menus = organizer?.enabled === true;
    const fullscreen = menus && organizer.fullscreen !== false && FullscreenManager.isSupported(this.el.nativeElement);
    this.organizerConfig = {
      fields: menus && this.legendChips.length ? this.legendChips.map(c => ({ id: c.key, label: c.label, state: 'ready' as const })) : undefined,
      groups: menus && organizer.groupBy?.length ? organizer.groupBy.map(({ key, label, icon }) => ({ id: key, label, icon })) : undefined,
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
      visibleFields: this.legendChips.filter(c => c.active).map(c => c.key),
      selectedGroupBy: this.groupByKey ?? undefined,
    };
  }

  /** Exporte en CSV les items affichés (après légende et recherche, y compris hors de la plage visible). */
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

  /** Mémorise les types masqués et le regroupement courants. */
  savePreferences(): void {
    if (!this.preferences) return;
    this.preferences.save({ hiddenTypes: [...this.hiddenTypes], groupBy: this.groupByKey });
    this.hasSavedPreferences = true;
    this.refreshOrganizer();
    this.showStatus(this.i18n.preferencesSaved);
  }

  /** Efface la vue mémorisée et revient à `initialHidden` / `defaultGroupBy`. */
  clearPreferences(): void {
    if (!this.preferences) return;
    this.preferences.clear();
    this.hasSavedPreferences = false;
    this.applyInitialHidden(true);
    this.applyInitialGroupBy(true);
    this.refreshAndRender();
    this.legendChange.emit([...this.hiddenTypes]);
    this.groupByChange.emit(this.groupByKey);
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

  /** Le gestionnaire suit `preferences.id` ; une vue sauvegardée prime sur `initialHidden` / `defaultGroupBy` au premier chargement. */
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
    this.hiddenTypes = new Set(saved.hiddenTypes);
    this.groupByKey = this.config.organizer?.groupBy?.some(def => def.key === saved.groupBy) ? saved.groupBy : null;
  }

  /** `initialHidden` est appliqué au premier affichage, puis à chaque fois qu'il change. */
  private applyInitialHidden(force = false): void {
    const initial = this.config?.legend?.initialHidden;
    const signature = initial?.join('\u0000');
    if (!force && signature === this.lastInitialHidden) return;
    this.lastInitialHidden = signature;
    this.hiddenTypes = new Set(initial ?? []);
  }

  /** `defaultGroupBy` est appliqué au premier affichage, puis à chaque fois qu'il change. */
  private applyInitialGroupBy(force = false): void {
    const initial = this.config?.organizer?.defaultGroupBy;
    if (!force && initial === this.lastDefaultGroupBy) return;
    this.lastDefaultGroupBy = initial;
    this.groupByKey = this.config?.organizer?.groupBy?.some(def => def.key === initial) ? initial! : null;
  }

  /** `initialQuery` est appliquée au premier affichage, puis à chaque fois qu'elle change. */
  private applyInitialQuery(): void {
    const initial = this.config?.search?.initialQuery;
    if (initial === this.lastInitialQuery) return;
    this.lastInitialQuery = initial;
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

  private get activeGroupBy(): TimelineGroupByDef<T> | undefined {
    return this.groupByKey === null ? undefined : this.config.organizer?.groupBy?.find(def => def.key === this.groupByKey);
  }

  /** Met à jour le DataSet par différence pour que vis-timeline conserve la plage visible. */
  private syncData(): void {
    const legend = this.config.legend;
    const groupBy = this.activeGroupBy;
    const mapped = mapTimelineItems(groupBy ? { ...this.config.item, group: groupBy.group } : this.config.item, this.data, {
      inProgress: this.config.inProgress,
      legendType: legend?.type,
    });
    this.rows = mapped.rows;
    this.types = mapped.types;
    this.allItems = mapped.items;
    this.legendChips = legend ? buildLegendChips(legend, this.types, this.hiddenTypes) : [];
    const typed = legend ? filterItemsByLegend(this.allItems, this.types, this.hiddenTypes) : this.allItems;
    this.searchedItems = this.appliedQuery
      ? filterItemsByQuery(typed, this.rows, this.appliedQuery, this.config.search?.searchFields)
      : typed;
    this.matchedCount = this.searchedItems.length;
    this.renderItems();
  }

  /**
   * Avant le premier cadrage, tous les items sont chargés (`fit()` s'appuie sur le DataSet) ;
   * ensuite, au-delà du seuil, seuls les items de la plage visible le sont.
   */
  private renderItems(): void {
    const window = this.fitted && this.timeline && isWindowingActive(this.config.windowing, this.searchedItems.length)
      ? this.timeline.getWindow()
      : undefined;
    const visible = window
      ? filterItemsByRange(this.searchedItems, window, this.config.windowing?.padding ?? DEFAULT_WINDOWING_PADDING)
      : this.searchedItems;
    this.syncDataSet(this.items, visible);
  }

  private syncGroups(): void {
    const groupBy = this.activeGroupBy;
    const groups = buildTimelineGroups(groupBy ? buildGroupsFromItems(this.allItems, this.rows, groupBy) : this.config.groups);
    this.hasGroups = groups.length > 0;
    const hideEmpty = this.appliedQuery !== '' && this.config.search?.hideEmptyGroups !== false;
    this.syncDataSet(this.groups, hideEmpty ? filterGroupsByItems(groups, this.searchedItems) : groups);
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
    const nextIds = new Set(next.map(d => d.id));
    const stale = set.getIds().filter(id => !nextIds.has(id));
    if (stale.length) set.remove(stale);
    if (next.length) set.update(next);
  }

  /** vis-timeline ne cadre la vue qu'à la création : on cadre à la première arrivée de données. */
  private fitIfNeeded(): void {
    if (this.fitted || !this.timeline || this.searchedItems.length === 0) return;
    this.fitted = true;
    const { start, end } = this.config.options ?? {};
    if (start === undefined && end === undefined) this.timeline.fit({ animation: false });
    this.renderItems();
  }

  private bindEvents(timeline: Timeline): void {
    const itemEvent = (props: any): TimelineItemEvent<T> | null =>
      props?.item == null ? null : { id: props.item, row: this.rows.get(props.item), event: props.event };

    timeline.on('click', props => {
      const event = itemEvent(props);
      if (event) this.zone.run(() => this.itemClick.emit(event));
    });
    timeline.on('doubleClick', props => {
      const event = itemEvent(props);
      if (event) this.zone.run(() => this.itemDoubleClick.emit(event));
    });
    timeline.on('rangechanged', props => {
      this.renderItems();
      this.zone.run(() => this.rangeChange.emit({ start: props.start, end: props.end, byUser: props.byUser }));
    });
  }

  private observeResize(): void {
    if (typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver(() => this.timeline?.redraw());
    this.resizeObserver.observe(this.host.nativeElement);
  }
}
