import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OrganizerMenuNavDirective } from './organizer-menu-nav.directive';

@Component({
  standalone: true,
  imports: [OrganizerMenuNavDirective],
  template: `
    <div class="outer" (keydown)="outerKeys.push($event.key)">
      <div organizerMenuNav class="host">
        <button class="organizer-submenu-item" id="a">A</button>
        <button class="organizer-submenu-item" id="b" disabled>B</button>
        <button class="organizer-submenu-item" id="c">C</button>
      </div>
    </div>`,
})
class HostComponent {
  outerKeys: string[] = [];
}

describe('OrganizerMenuNavDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  const el = (id: string) => fixture.nativeElement.querySelector('#' + id) as HTMLButtonElement;
  const press = (key: string, target: HTMLElement = el('a')) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  });

  afterEach(() => fixture.nativeElement.remove());

  it('donne le focus à la première entrée active quand le sous-menu apparaît', async () => {
    for (let i = 0; i < 40 && document.activeElement !== el('a'); i++) await new Promise(r => setTimeout(r, 25));
    expect(document.activeElement).toBe(el('a'));
  });

  it('déplace le focus avec les flèches en ignorant les entrées désactivées, de façon circulaire', () => {
    press('ArrowDown');
    el('c').focus();
    expect(document.activeElement).toBe(el('c'));
    press('ArrowDown', el('c'));
    expect(document.activeElement).toBe(el('a'));
    press('ArrowUp', el('a'));
    expect(document.activeElement).toBe(el('c'));
    press('Home', el('c'));
    expect(document.activeElement).toBe(el('a'));
    press('End', el('a'));
    expect(document.activeElement).toBe(el('c'));
  });

  it('empêche le défilement de la page et la remontée des flèches', () => {
    const event = press('ArrowDown');
    expect(event.defaultPrevented).toBeTrue();
    expect(fixture.componentInstance.outerKeys).toEqual([]);
  });

  it('laisse remonter Échap et ← pour que mat-menu ferme le sous-menu', () => {
    press('Escape');
    press('ArrowLeft');
    expect(fixture.componentInstance.outerKeys).toEqual(['Escape', 'ArrowLeft']);
  });

  it('rend le focus à l\'entrée de même rang quand les boutons sont recréés', async () => {
    const host = fixture.nativeElement.querySelector('.host') as HTMLElement;
    el('c').focus();
    host.innerHTML = '<button class="organizer-submenu-item" id="a">A</button><button class="organizer-submenu-item" id="b" disabled>B</button><button class="organizer-submenu-item" id="c">C</button>';
    for (let i = 0; i < 40 && document.activeElement !== el('c'); i++) await new Promise(r => setTimeout(r, 25));
    expect(document.activeElement).toBe(el('c'));
  });

  it('retient les autres touches (Tab, lettres) pour ne pas fermer le menu', () => {
    press('Tab');
    press('a');
    expect(fixture.componentInstance.outerKeys).toEqual([]);
  });
});
