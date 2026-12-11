import { TimelineFieldDef, TimelineLabelledValue } from '../model/jquery-timeline.model';

export type TimelineContent = string | HTMLElement | undefined;

/** Texte d'une valeur de champ ; chaîne vide si la valeur est vide. */
export function formatFieldValue(value: unknown): string {
  if (value == null || value === '') return '';
  if (value instanceof Date) return value.toLocaleString();
  if (Array.isArray(value)) return value.map(formatFieldValue).filter(Boolean).join(', ');
  return String(value);
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

interface FieldValue {
  label: string;
  text: string;
}

function isLabelledValue(value: unknown): value is TimelineLabelledValue {
  return typeof value === 'object' && value !== null && !(value instanceof Date) && !Array.isArray(value)
    && 'label' in value && 'value' in value;
}

/** Valeur d'un champ pour une cible (`label` ou `tooltip`), `null` si le champ n'y est pas affiché ou si la valeur est vide. */
function readField<T>(field: TimelineFieldDef<T>, row: T, idx: number, target: 'label' | 'tooltip'): FieldValue | null {
  const fieldTarget = field.target ?? 'both';
  if (fieldTarget !== 'both' && fieldTarget !== target) return null;
  const raw = field.value(row, idx);
  const { label, value } = isLabelledValue(raw) ? raw : { label: field.label, value: raw };
  const text = formatFieldValue(value);
  return text ? { label, text } : null;
}

function readFields<T>(fields: readonly TimelineFieldDef<T>[], row: T, idx: number, target: 'label' | 'tooltip'): FieldValue[] {
  return fields.map(field => readField(field, row, idx, target)).filter((v): v is FieldValue => v !== null);
}

/**
 * Remplace le contenu de l'item par la valeur du champ actif, comme une cellule de tableau :
 * sans valeur pour la ligne, le libellé est vide. Sans champ affiché dans la barre, le contenu d'origine est conservé.
 */
export function decorateContent<T>(content: TimelineContent, fields: readonly TimelineFieldDef<T>[], row: T, idx: number): TimelineContent {
  if (!fields.some(f => (f.target ?? 'both') !== 'tooltip')) return content;
  const [value] = readFields(fields, row, idx, 'label');
  return value ? escapeHtml(value.text) : '';
}

/** Ajoute une ligne « libellé : valeur » par champ affiché dans le tooltip d'un item. */
export function decorateTitle<T>(title: TimelineContent, fields: readonly TimelineFieldDef<T>[], row: T, idx: number): TimelineContent {
  const values = readFields(fields, row, idx, 'tooltip');
  if (!values.length) return title;
  if (title instanceof HTMLElement) {
    const wrapper = document.createElement('div');
    wrapper.append(title.cloneNode(true));
    for (const { label, text } of values) {
      const line = document.createElement('div');
      const name = document.createElement('b');
      name.textContent = label;
      line.append(name, document.createTextNode(` : ${text}`));
      wrapper.append(line);
    }
    return wrapper;
  }
  const lines = values.map(({ label, text }) => `<b>${escapeHtml(label)}</b> : ${escapeHtml(text)}`).join('<br>');
  return title ? `${title}<br>${lines}` : lines;
}
