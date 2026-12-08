import { NgIf } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { field } from '@oneteme/jquery-core';
import { TimelineComponent, TimelineInstance, TimelineItemEvent, TimelineProvider, formatTimelineRange, httpStatusClass } from '@oneteme/jquery-timeline';

interface Task {
  id: number;
  label: string;
  start: Date;
  end: Date | null;
  lane: string;
  kind: string;
  status?: number;
}

const T0 = new Date().setHours(9, 0, 0, 0);
const min = (m: number) => new Date(T0 + m * 60_000);
const KIND_LABELS: Record<string, string> = { build: 'Build', test: 'Tests', deploy: 'Déploiement', alert: 'Alerte', job: 'Jobs' };

@Component({
  selector: 'app-timeline-demo',
  standalone: true,
  imports: [NgIf, RouterLink, TimelineComponent],
  templateUrl: './timeline-demo.component.html',
  styleUrls: ['./timeline-demo.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimelineDemoComponent {
  tasks: Task[] = [
    { id: 1, label: 'Build', start: min(0), end: min(25), lane: 'ci', kind: 'build' },
    { id: 2, label: 'Tests', start: min(25), end: min(70), lane: 'ci', kind: 'test' },
    { id: 3, label: 'Déploiement', start: min(70), end: min(85), lane: 'ops', kind: 'deploy', status: 500 },
    { id: 4, label: 'Smoke tests', start: min(85), end: min(100), lane: 'ops', kind: 'test', status: 404 },
    { id: 5, label: 'Alerte', start: min(60), end: null, lane: 'ops', kind: 'alert' },
  ];

  config: TimelineProvider<Task> = {
    height: '360px',
    item: {
      id: field('id'),
      start: field('start'),
      end: field('end'),
      content: field('label'),
      group: field('lane'),
      className: (t: Task) => httpStatusClass(t.status),
      title: (t: Task) => `${t.label}<br>${formatTimelineRange(t.start, t.end)}`,
    },
    groups: [
      { id: 'pipeline', content: 'Pipeline' },
      { id: 'ci', content: 'CI', parent: 'pipeline' },
      { id: 'ops', content: 'Ops', parent: 'pipeline' },
    ],
    inProgress: { enabled: true },
    search: { enabled: true, searchFields: ['label', 'lane', 'status'] },
    legend: {
      type: field('kind'),
      entries: [
        { key: 'build', label: 'Build' },
        { key: 'test', label: 'Tests' },
        { key: 'deploy', label: 'Déploiement' },
        { key: 'alert', label: 'Alerte' },
        { key: 'job', label: 'Jobs' },
      ],
    },
    organizer: {
      enabled: true,
      defaultGroupBy: undefined,
      groupBy: [
        { key: 'kind', label: 'Type', group: field('kind'), groupLabel: v => KIND_LABELS[String(v)] ?? String(v) },
        { key: 'status', label: 'Statut', group: (t: Task) => (t.status ? String(t.status) : undefined), groupLabel: v => String(v), fallbackLabel: 'OK' },
      ],
      fields: [
        { key: 'lane', label: 'Lane', value: (t: Task) => t.lane, target: 'tooltip' },
        { key: 'status', label: 'Statut', value: (t: Task) => t.status, target: 'both', visible: false },
      ],
      filters: [
        { key: 'lane', label: 'Lane', value: (t: Task) => t.lane },
        { key: 'status', label: 'Statut', value: (t: Task) => t.status, formatLabel: v => (v === '404' ? '404 · client' : v === '500' ? '500 · serveur' : v) },
      ],
    },
    export: { enabled: true, filename: 'timeline-demo.csv' },
    preferences: { enabled: true, id: 'timeline-demo' },
    customTimes: [{ id: 'release', time: min(70), title: 'Release' }],
  };

  lastClick = '';
  visibleCount = this.tasks.length;
  private timeline?: TimelineInstance;

  addTask(): void {
    const id = this.tasks.length + 1;
    this.tasks = [...this.tasks, { id, label: `Tâche ${id}`, start: min(100 + id * 5), end: min(110 + id * 5), lane: id % 2 ? 'ci' : 'ops', kind: 'build' }];
  }

  loadMany(): void {
    const base = this.tasks.length;
    this.tasks = [
      ...this.tasks,
      ...Array.from({ length: 2000 }, (_, i): Task => ({
        id: base + i + 1,
        label: `Job ${i + 1}`,
        start: min(120 + i * 3),
        end: min(120 + i * 3 + 2),
        lane: i % 2 ? 'ci' : 'ops',
        kind: 'job',
      })),
    ];
  }

  onReady(timeline: TimelineInstance): void {
    this.timeline = timeline;
  }

  onRangeChange(): void {
    this.visibleCount = this.timeline?.getVisibleItems().length ?? 0;
  }

  onItemClick(e: TimelineItemEvent<Task>): void {
    this.lastClick = e.row?.label ?? String(e.id);
  }
}
