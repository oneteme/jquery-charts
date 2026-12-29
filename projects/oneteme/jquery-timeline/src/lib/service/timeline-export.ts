import type { DataItem } from 'vis-timeline';
import { TimelineExportColumn, TimelineId } from '../model/jquery-timeline.model';
import { pad } from './timeline-utils';

/** En-têtes des colonnes par défaut (libellés localisables via `JQTL_I18N`). */
export interface TimelineExportHeaders {
  id: string;
  label: string;
  start: string;
  end: string;
  group: string;
  type: string;
}

export interface TimelineCsvInput<T> {
  items: DataItem[];
  rows: Map<TimelineId, T>;
  types: Map<TimelineId, string>;
  /** Libellé des lanes, pour exporter leur nom plutôt que leur identifiant. */
  groupLabels: Map<TimelineId, string>;
  columns?: TimelineExportColumn<T>[];
  headers: TimelineExportHeaders;
}

/**
 * Échappe une valeur CSV (guillemets, virgules, retours à la ligne).
 * Les textes pouvant être interprétés comme une formule par un tableur (`=`, `+`, `-`, `@`, tabulation, retour chariot)
 * sont préfixés d'une apostrophe (injection CSV). Les nombres ne sont jamais modifiés.
 */
export function escapeCsv(value: unknown): string {
  let text = value == null ? '' : String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** CSV des items fournis. Sans `columns` : id, libellé, début, fin, groupe, type. */
export function buildTimelineCsv<T>(input: TimelineCsvInput<T>): string {
  const { items, rows, types, groupLabels, columns, headers } = input;
  const lines: unknown[][] = [];
  if (columns?.length) {
    lines.push(columns.map(c => c.header));
    for (const item of items) {
      const row = rows.get(item.id as TimelineId);
      lines.push(columns.map(c => (row === undefined ? '' : c.value(row))));
    }
  } else {
    lines.push([headers.id, headers.label, headers.start, headers.end, headers.group, headers.type]);
    for (const item of items) {
      const id = item.id as TimelineId;
      const group = item.group as TimelineId | undefined;
      lines.push([
        id,
        stripHtml(item.content),
        formatDate(item.start),
        formatDate(item.end),
        group === undefined ? '' : groupLabels.get(group) ?? group,
        types.get(id) ?? item.type ?? '',
      ]);
    }
  }
  return lines.map(line => line.map(escapeCsv).join(',')).join('\n');
}

/** Télécharge un CSV (BOM UTF-8 pour une ouverture correcte sous Excel). */
export function downloadCsv(csv: string, filename: string): void {
  const name = filename.toLowerCase().endsWith('.csv') ? filename : `${filename}.csv`;
  const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // le navigateur lit le blob après le clic : la révocation immédiate peut annuler le téléchargement
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Libellé d'une lane, fourni en texte ou en élément HTML. */
export function groupLabelText(content: unknown): string {
  return content instanceof Node ? (content.textContent ?? '').replace(/\s+/g, ' ').trim() : String(content);
}

function stripHtml(value: unknown): string {
  return typeof value === 'string' ? value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '';
}

/** `YYYY-MM-DD HH:mm:ss.SSS` en heure locale (lisible par les tableurs, cohérent avec les tooltips). */
function formatDate(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  const date = new Date(value as Date | number);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}
