import { TimelinePreferencesManager } from './timeline-preferences';

describe('TimelinePreferencesManager', () => {
  const manager = new TimelinePreferencesManager('spec');

  afterEach(() => manager.clear());

  it('sauvegarde, relit et efface la vue', () => {
    expect(manager.load()).toBeNull();
    manager.save({ hiddenTypes: ['build'], groupBy: 'kind' });
    expect(manager.hasSaved()).toBeTrue();
    expect(manager.load()).toEqual({ hiddenTypes: ['build'], groupBy: 'kind' });
    manager.clear();
    expect(manager.hasSaved()).toBeFalse();
  });

  it('ignore une valeur corrompue ou invalide', () => {
    localStorage.setItem(manager.key, '{pas du json');
    expect(manager.load()).toBeNull();
    localStorage.setItem(manager.key, JSON.stringify({ hiddenTypes: 'x' }));
    expect(manager.load()).toBeNull();
  });

  it('sépare les vues par identifiant', () => {
    const other = new TimelinePreferencesManager('other');
    manager.save({ hiddenTypes: [], groupBy: null });
    expect(other.load()).toBeNull();
  });
});
