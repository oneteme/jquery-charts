import { TimelineFieldDef } from '../model/jquery-timeline.model';

const LABEL_SEPARATOR = ' · ';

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

function readFields<T>(fields: readonly TimelineFieldDef<T>[], row: T, idx: number, targets: ReadonlyArray<'label' | 'tooltip'>): FieldValue[] {
  const result: FieldValue[] = [];
  for (const field of fields) {
    const target = field.target ?? 'both';
    if (target !== 'both' && !targets.includes(target)) continue;
    const text = formatFieldValue(field.value(row, idx));
    if (text) result.push({ label: field.label, text });
  }
  return result;
}

/** Ajoute les champs visibles au contenu d'un item (valeurs échappées, jamais le contenu d'origine modifié). */
export function decorateContent<T>(content: TimelineContent, fields: readonly TimelineFieldDef<T>[], row: T, idx: number): TimelineContent {
  const values = readFields(fields, row, idx, ['label']);
  if (!values.length) return content;
  if (content instanceof HTMLElement) {
    const wrapper = document.createElement('span');
    wrapper.append(content.cloneNode(true), ...values.map(v => document.createTextNode(LABEL_SEPARATOR + v.text)));
    return wrapper;
  }
  return (content ?? '') + values.map(v => escapeHtml(LABEL_SEPARATOR + v.text)).join('');
}

/** Ajoute une ligne « libellé : valeur » par champ visible au tooltip d'un item. */
export function decorateTitle<T>(title: TimelineContent, fields: readonly TimelineFieldDef<T>[], row: T, idx: number): TimelineContent {
  const values = readFields(fields, row, idx, ['tooltip']);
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
