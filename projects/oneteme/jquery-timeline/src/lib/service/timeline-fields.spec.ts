import { TimelineFieldDef } from '../model/jquery-timeline.model';
import { decorateContent, decorateTitle, escapeHtml, formatFieldValue } from './timeline-fields';

interface Row {
  thread?: string | null;
  status?: number;
}

const thread: TimelineFieldDef<Row> = { key: 'thread', label: 'Thread', value: r => r.thread };
const status: TimelineFieldDef<Row> = { key: 'status', label: 'Statut', value: r => r.status, target: 'tooltip' };
const labelOnly: TimelineFieldDef<Row> = { key: 'l', label: 'L', value: r => r.thread, target: 'label' };

describe('formatFieldValue', () => {
  it('formate les valeurs et ignore les valeurs vides', () => {
    expect(formatFieldValue(null)).toBe('');
    expect(formatFieldValue('')).toBe('');
    expect(formatFieldValue(0)).toBe('0');
    expect(formatFieldValue(['a', null, 'b'])).toBe('a, b');
  });

  it('échappe le HTML', () => {
    expect(escapeHtml('<b>"&\'')).toBe('&lt;b&gt;&quot;&amp;&#39;');
  });
});

describe('decorateContent', () => {
  it('remplace le contenu par la valeur du champ, échappée', () => {
    expect(decorateContent('Task', [thread, status], { thread: '<t1>', status: 200 }, 0)).toBe('&lt;t1&gt;');
  });

  it('conserve le contenu d\'origine si la ligne n\'a pas la valeur du champ actif', () => {
    const icon = document.createElement('i');
    expect(decorateContent(icon, [thread], { thread: null }, 0)).toBe(icon);
  });

  it('laisse le contenu intact sans champ ou si le champ n\'est pas affiché dans la barre', () => {
    expect(decorateContent('Task', [], {}, 0)).toBe('Task');
    expect(decorateContent('Task', [status], { status: 200 }, 0)).toBe('Task');
  });

  it('remplace un élément sans modifier l\'original', () => {
    const element = document.createElement('i');
    element.textContent = 'Task';
    expect(decorateContent(element, [labelOnly], { thread: 'm1' }, 0)).toBe('m1');
    expect(element.textContent).toBe('Task');
  });

  it('utilise la valeur propre à la ligne dans la barre', () => {
    const schema: TimelineFieldDef<Row> = { key: 'name', label: 'Nom', value: r => ({ label: 'Schéma', value: r.thread }) };
    expect(decorateContent('Task', [schema], { thread: 'app' }, 0)).toBe('app');
    expect(decorateContent('Task', [schema], { thread: null }, 0)).toBe('Task');
  });
});

describe('decorateTitle', () => {
  it('ajoute une ligne par champ du tooltip', () => {
    expect(decorateTitle('Titre', [thread, status, labelOnly], { thread: 'm1', status: 200 }, 0))
      .toBe('Titre<br><b>Thread</b> : m1<br><b>Statut</b> : 200');
  });

  it('utilise le libellé propre à la ligne dans le tooltip', () => {
    const schema: TimelineFieldDef<Row> = { key: 'name', label: 'Nom', value: r => ({ label: 'Schéma', value: r.thread }) };
    expect(decorateTitle(undefined, [schema], { thread: 'app' }, 0)).toBe('<b>Schéma</b> : app');
  });

  it('crée le tooltip s\'il n\'existait pas, et le laisse intact sans valeur', () => {
    expect(decorateTitle(undefined, [status], { status: 500 }, 0)).toBe('<b>Statut</b> : 500');
    expect(decorateTitle('Titre', [status], {}, 0)).toBe('Titre');
  });
});
