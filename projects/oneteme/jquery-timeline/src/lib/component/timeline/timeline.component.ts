import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, NgZone,
  OnChanges, OnDestroy, Output, SimpleChanges, ViewChild, ViewEncapsulation,
} from '@angular/core';
import { mergeDeep } from '@oneteme/jquery-core';
import { DataSet } from 'vis-data';
import { DataGroup, DataItem, Timeline, TimelineOptions } from 'vis-timeline';
import {
  TimelineId, TimelineItemEvent, TimelineProvider, TimelineRangeEvent,
} from '../../model/jquery-timeline.model';
import { mapTimelineItems } from '../../service/timeline-mapper';
import { buildTimelineGroups } from '../../service/timeline-groups';
import {
  DEFAULT_WINDOWING_PADDING, filterItemsByRange, isWindowingActive,
} from '../../service/timeline-windowing';

const DEFAULT_OPTIONS: TimelineOptions = {
  tooltip: { followMouse: true },
};

@Component({
  selector: 'jquery-timeline',
  standalone: true,
  template: '<div #host class="jqt-timeline-host"></div>',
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
  /** Émis une fois l'instance vis-timeline créée : permet d'accéder à l'API native. */
  @Output() timelineReady = new EventEmitter<Timeline>();

  @ViewChild('host', { static: true }) private host!: ElementRef<HTMLElement>;

  private timeline?: Timeline;
  private readonly items = new DataSet<DataItem>();
  private readonly groups = new DataSet<DataGroup>();
  private rows = new Map<TimelineId, T>();
  private allItems: DataItem[] = [];
  private hasGroups = false;
  private fitted = false;
  private customTimeIds: TimelineId[] = [];
  private resizeObserver?: ResizeObserver;

  constructor(private readonly zone: NgZone) {}

  ngAfterViewInit(): void {
    this.syncData();
    this.syncGroups();
    this.zone.runOutsideAngular(() => {
      this.timeline = new Timeline(this.host.nativeElement, this.items, this.buildOptions());
      if (this.hasGroups) this.timeline.setGroups(this.groups);
      this.syncCustomTimes();
      this.bindEvents(this.timeline);
      this.observeResize();
    });
    this.fitIfNeeded();
    this.timelineReady.emit(this.timeline);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.timeline) return;
    this.zone.runOutsideAngular(() => {
      if (changes['config']) {
        this.syncGroups();
        this.timeline!.setGroups(this.hasGroups ? this.groups : (null as unknown as DataSet<DataGroup>));
        this.timeline!.setOptions(this.buildOptions());
        this.syncCustomTimes();
      }
      if (changes['config'] || changes['data']) {
        this.syncData();
        this.fitIfNeeded();
      }
    });
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.timeline?.destroy();
    this.timeline = undefined;
  }

  private buildOptions(): TimelineOptions {
    const options = mergeDeep({}, DEFAULT_OPTIONS, this.config?.options ?? {}) as TimelineOptions;
    if (this.config?.height) options.height = this.config.height;
    return options;
  }

  /** Met à jour le DataSet par différence pour que vis-timeline conserve la plage visible. */
  private syncData(): void {
    const mapped = mapTimelineItems(this.config.item, this.data, { inProgress: this.config.inProgress });
    this.rows = mapped.rows;
    this.allItems = mapped.items;
    this.renderItems();
  }

  /**
   * Avant le premier cadrage, tous les items sont chargés (`fit()` s'appuie sur le DataSet) ;
   * ensuite, au-delà du seuil, seuls les items de la plage visible le sont.
   */
  private renderItems(): void {
    const window = this.fitted && this.timeline && isWindowingActive(this.config.windowing, this.allItems.length)
      ? this.timeline.getWindow()
      : undefined;
    const visible = window
      ? filterItemsByRange(this.allItems, window, this.config.windowing?.padding ?? DEFAULT_WINDOWING_PADDING)
      : this.allItems;
    this.syncDataSet(this.items, visible);
  }

  private syncGroups(): void {
    const groups = buildTimelineGroups(this.config.groups);
    this.hasGroups = groups.length > 0;
    this.syncDataSet(this.groups, groups);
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
    if (this.fitted || !this.timeline || this.allItems.length === 0) return;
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
