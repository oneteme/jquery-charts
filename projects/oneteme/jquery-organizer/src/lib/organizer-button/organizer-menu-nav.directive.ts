import { Directive, ElementRef, NgZone, OnDestroy, OnInit, inject } from '@angular/core';

const ITEM_SELECTOR = 'button.organizer-submenu-item:not([disabled])';

/**
 * Navigation clavier des sous-menus de l'organizer.
 *
 * Leurs entrées sont de simples `<button>` : `mat-menu` ne les connaît pas et ne peut donc ni les
 * parcourir ni leur donner le focus. Cette directive donne le focus à la première entrée à chaque affichage,
 * déplace le focus avec les flèches / Début / Fin, et laisse remonter Échap et ← à `mat-menu`
 * pour qu'il referme le sous-menu. Les autres touches restent locales : elles ne ferment pas le menu.
 */
@Directive({
  selector: '[organizerMenuNav]',
  standalone: true,
  host: { '(keydown)': 'onKeydown($event)', '(focusin)': 'onFocusin($event)' },
})
export class OrganizerMenuNavDirective implements OnInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);
  private observer?: IntersectionObserver;
  private mutations?: MutationObserver;
  private focusedIndex = -1;

  ngOnInit(): void {
    // Le contenu d'un `mat-menu` est instancié au chargement du parent mais n'est rattaché au DOM qu'à l'ouverture :
    // c'est son apparition à l'écran, et non sa création, qui déclenche la prise de focus.
    this.zone.runOutsideAngular(() => {
      if (typeof IntersectionObserver !== 'undefined') {
        this.observer = new IntersectionObserver(entries => {
          if (entries.some(e => e.isIntersecting) && !this.host.contains(this.host.ownerDocument.activeElement)) {
            this.items()[0]?.focus({ preventScroll: true });
          }
        });
        this.observer.observe(this.host);
      }
      // Une action recrée parfois les boutons (nouvelle configuration) : le focus tombe alors sur <body>
      // et le menu ne répond plus au clavier. On le rend à l'entrée de même rang.
      if (typeof MutationObserver !== 'undefined') {
        this.mutations = new MutationObserver(() => this.restoreFocus());
        this.mutations.observe(this.host, { childList: true, subtree: true });
      }
    });
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.mutations?.disconnect();
  }

  onFocusin(event: FocusEvent): void {
    this.focusedIndex = this.items().indexOf(event.target as HTMLButtonElement);
  }

  private restoreFocus(): void {
    const doc = this.host.ownerDocument;
    if (this.focusedIndex < 0 || !this.host.isConnected) return;
    const active = doc.activeElement;
    if (active && active !== doc.body) return;
    const items = this.items();
    if (!items.length) return;
    items[Math.min(this.focusedIndex, items.length - 1)].focus({ preventScroll: true });
  }

  onKeydown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'Escape':
      case 'ArrowLeft':
        return;
      case 'ArrowDown':
      case 'ArrowUp':
      case 'Home':
      case 'End':
        this.moveFocus(event);
        return;
      default:
        event.stopPropagation();
    }
  }

  private items(): HTMLButtonElement[] {
    return Array.from(this.host.querySelectorAll<HTMLButtonElement>(ITEM_SELECTOR));
  }

  private moveFocus(event: KeyboardEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const items = this.items();
    if (!items.length) return;
    const last = items.length - 1;
    const current = items.indexOf(this.host.ownerDocument.activeElement as HTMLButtonElement);
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? last
      : event.key === 'ArrowDown' ? (current < 0 || current === last ? 0 : current + 1)
      : (current <= 0 ? last : current - 1);
    items[next].focus({ preventScroll: true });
  }
}
