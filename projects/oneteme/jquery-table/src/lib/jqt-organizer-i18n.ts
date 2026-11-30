import { inject } from '@angular/core';
import { ORGANIZER_I18N, OrganizerI18n } from '@oneteme/jquery-organizer';
import { JqtI18n, JQT_I18N } from './jqt-i18n.token';

/** Libellés de jquery-organizer qui reprennent un libellé déjà exposé par `JQT_I18N`. */
const ORGANIZER_FROM_JQT: ReadonlyArray<readonly [keyof OrganizerI18n, keyof JqtI18n]> = [
  ['menuFields', 'viewMenuFields'],
  ['menuGroupBy', 'viewMenuGroupBy'],
  ['menuSliceBy', 'viewMenuSliceBy'],
  ['export', 'exportButtonLabel'],
  ['preferences', 'preferencesMenuLabel'],
  ['preferencesEdit', 'preferencesEdit'],
  ['preferencesSave', 'preferencesSave'],
  ['preferencesClear', 'preferencesClear'],
  ['expandFilterTitle', 'expandFilterTitle'],
  ['collapseFilterTitle', 'collapseFilterTitle'],
  ['filterPanelTitle', 'filterPanelTitle'],
  ['filterBlockDefaultTitle', 'filterBlockDefaultTitle'],
  ['filterEmptyState', 'filterEmptyState'],
];

/**
 * Applique les libellés fournis via `JQT_I18N` au menu et au panneau de filtres de jquery-organizer, pour que
 * le tableau se localise en un seul endroit. Un `ORGANIZER_I18N` fourni plus haut reste pris en compte ;
 * les clés explicites de `JQT_I18N` l'emportent.
 */
export function bridgeOrganizerI18n(
  jqt: Partial<JqtI18n> | null,
  parent: Partial<OrganizerI18n> | null,
): Partial<OrganizerI18n> {
  const bridged: Record<string, unknown> = { ...parent };
  for (const [organizerKey, jqtKey] of ORGANIZER_FROM_JQT) {
    const value = jqt?.[jqtKey];
    if (value !== undefined) bridged[organizerKey] = value;
  }
  return bridged as Partial<OrganizerI18n>;
}

export function provideOrganizerI18nFromJqt(): Partial<OrganizerI18n> {
  return bridgeOrganizerI18n(
    inject(JQT_I18N, { optional: true }),
    inject(ORGANIZER_I18N, { optional: true, skipSelf: true }),
  );
}
