import { JQTL_I18N_DEFAULTS, resolveTimelineI18n } from './jqtl-i18n.token';

describe('resolveTimelineI18n', () => {
  it('retourne les défauts sans surcharge', () => {
    expect(resolveTimelineI18n()).toEqual(JQTL_I18N_DEFAULTS);
    expect(resolveTimelineI18n(null)).toEqual(JQTL_I18N_DEFAULTS);
  });

  it('applique une surcharge partielle sans toucher aux autres clés', () => {
    const i18n = resolveTimelineI18n({ emptyState: 'No data' });
    expect(i18n.emptyState).toBe('No data');
    expect(i18n.searchPlaceholder).toBe(JQTL_I18N_DEFAULTS.searchPlaceholder);
  });

  it('ignore les valeurs undefined', () => {
    expect(resolveTimelineI18n({ noResults: undefined }).noResults).toBe(JQTL_I18N_DEFAULTS.noResults);
  });
});
