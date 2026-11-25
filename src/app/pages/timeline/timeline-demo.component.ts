import { NgIf } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { field } from '@oneteme/jquery-core';
import { TimelineComponent, TimelineInstance, TimelineItemEvent, TimelineProvider, formatTimelineRange, httpStatusClass } from '@oneteme/jquery-timeline';

interface Task {
  id: number;
  label: string;
  start: Date;
  end: Date | null;
  lane: string;
  status?: number;
}

const T0 = new Date().setHours(9, 0, 0, 0);
const min = (m: number) => new Date(T0 + m * 60_000);

@Component({
  selector: 'app-timeline-demo',
  standalone: true,
  imports: [NgIf, TimelineComponent],
  templateUrl: './timeline-demo.component.html',
  styleUrls: ['./timeline-demo.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimelineDemoComponent {
  tasks: Task[] = [
    { id: 1, label: 'Build', start: min(0), end: min(25), lane: 'ci' },
    { id: 2, label: 'Tests', start: min(25), end: min(70), lane: 'ci' },
    { id: 3, label: 'Déploiement', start: min(70), end: min(85), lane: 'ops', status: 500 },
    { id: 4, label: 'Smoke tests', start: min(85), end: min(100), lane: 'ops', status: 404 },
    { id: 5, label: 'Alerte', start: min(60), end: null, lane: 'ops' },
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
    customTimes: [{ id: 'release', time: min(70), title: 'Release' }],
  };

  lastClick = '';
  visibleCount = this.tasks.length;
  private timeline?: TimelineInstance;

  addTask(): void {
    const id = this.tasks.length + 1;
    this.tasks = [...this.tasks, { id, label: `Tâche ${id}`, start: min(100 + id * 5), end: min(110 + id * 5), lane: id % 2 ? 'ci' : 'ops' }];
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
      })),
    ];
  }

  onReady(timeline: TimelineInstance): void {
    this.timeline = timeline;
  }

  onRangeChange(): void {
    this.visibleCount = (this.timeline as any)?.itemsData?.length ?? 0;
  }

  onItemClick(e: TimelineItemEvent<Task>): void {
    this.lastClick = e.row?.label ?? String(e.id);
  }
}
