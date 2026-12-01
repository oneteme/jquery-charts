import { bridgeOrganizerI18n } from './jqt-organizer-i18n';

describe('bridgeOrganizerI18n', () => {
  it('reprend les libellés JQT_I18N correspondants', () => {
    const result = bridgeOrganizerI18n(
      { viewMenuFields: 'Columns', viewMenuGroupBy: 'Group by', preferencesMenuLabel: 'Preferences', expandFilterTitle: 'Expand' },
      null,
    );
    expect(result.menuFields).toBe('Columns');
    expect(result.menuGroupBy).toBe('Group by');
    expect(result.preferences).toBe('Preferences');
    expect(result.expandFilterTitle).toBe('Expand');
    expect(result.menuSliceBy).toBeUndefined();
  });

  it('conserve un ORGANIZER_I18N parent, les clés JQT_I18N explicites l\'emportant', () => {
    const result = bridgeOrganizerI18n(
      { viewMenuFields: 'Columns' },
      { menuFields: 'Fields', menuTemplate: 'Preset', customizeView: 'Customize' },
    );
    expect(result.menuFields).toBe('Columns');
    expect(result.menuTemplate).toBe('Preset');
    expect(result.customizeView).toBe('Customize');
  });

  it('retourne un objet vide sans configuration', () => {
    expect(bridgeOrganizerI18n(null, null)).toEqual({});
  });
});
