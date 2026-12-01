import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { OrganizerButtonComponent, OrganizerButtonEvent, OrganizerConfig, OrganizerState } from '@oneteme/jquery-organizer';

/** Enveloppe `organizer-button` : isole la dépendance à jquery-organizer du composant principal. */
@Component({
  standalone: true,
  selector: 'timeline-organizer-button',
  imports: [OrganizerButtonComponent],
  template: `
    <organizer-button
      [config]="config"
      [state]="state"
      [hideMenuValues]="hideMenuValues"
      (viewChange)="viewChange.emit($event)">
    </organizer-button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimelineOrganizerButtonComponent {
  @Input() config!: OrganizerConfig;
  @Input() state?: OrganizerState;
  @Input() hideMenuValues = false;
  @Output() viewChange = new EventEmitter<OrganizerButtonEvent>();
}
