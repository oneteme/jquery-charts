import { TimelinePreferencesManager } from './timeline-preferences';

describe('TimelinePreferencesManager', () => {
  const manager = new TimelinePreferencesManager('spec');

  afterEach(() => manager.clear());

  it('sauvegarde, relit et efface la vue', () => {
    expect(manager.load()).toBeNull();
    const view = { filters: { type: ['build'] }, hiddenFilters: ['status'], fields: ['thread'], groupBy: 'kind' };
    manager.save(view);
    expect(manager.hasSaved()).toBeTrue();
    expect(manager.load()).toEqual(view);
    manager.clear();
    expect(manager.hasSaved()).toBeFalse();
  });

  it('ignore une valeur corrompue ou invalide', () => {
    localStorage.setItem(manager.key, '{pas du json');
    expect(manager.load()).toBeNull();
    localStorage.setItem(manager.key, JSON.stringify({ hiddenTypes: 'x' }));
    expect(manager.load()).toBeNull();
    localStorage.setItem(manager.key, JSON.stringify({ hiddenFilters: [], filters: null }));
    expect(manager.load()).toBeNull();
  });

  it('lit l\'ancien format en ne conservant que le regroupement', () => {
    localStorage.setItem(manager.key, JSON.stringify({ hiddenTypes: ['build'], groupBy: 'kind' }));
    expect(manager.load()).toEqual({ filters: {}, hiddenFilters: [], fields: null, groupBy: 'kind' });
  });

  it('sépare les vues par identifiant', () => {
    const other = new TimelinePreferencesManager('other');
    manager.save({ filters: {}, hiddenFilters: [], fields: null, groupBy: null });
    expect(other.load()).toBeNull();
  });
});
