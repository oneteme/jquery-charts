import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-timeline-demo',
  standalone: true,
  templateUrl: './timeline-demo.component.html',
  styleUrls: ['./timeline-demo.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimelineDemoComponent {}
