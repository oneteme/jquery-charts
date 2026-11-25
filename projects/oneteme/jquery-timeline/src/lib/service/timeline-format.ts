import { formatDuration } from '@oneteme/jquery-core';
import { TimelineDate } from '../model/jquery-timeline.model';

const pad = (value: number, size = 2) => String(value).padStart(size, '0');

/** `HH:mm:ss.SSS` (heure locale). */
export function formatTimelineTime(date: TimelineDate): string {
  const d = new Date(date);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/**
 * Texte de tooltip : `HH:mm:ss.SSS - HH:mm:ss.SSS (durée)`.
 * Sans fin, seul l'instant de début est affiché.
 */
export function formatTimelineRange(start: TimelineDate, end?: TimelineDate | null): string {
  if (end == null) return formatTimelineTime(start);
  const duration = formatDuration(new Date(end).getTime() - new Date(start).getTime());
  return `${formatTimelineTime(start)} - ${formatTimelineTime(end)} (${duration})`;
}

export interface HttpStatusClasses {
  /** Classe pour les statuts 4xx. Par défaut : `client-error`. */
  clientError?: string;
  /** Classe pour les statuts 5xx. Par défaut : `error`. */
  serverError?: string;
}

/** Classe CSS d'un item selon le statut HTTP (4xx / 5xx), chaîne vide sinon. */
export function httpStatusClass(status: number | null | undefined, classes: HttpStatusClasses = {}): string {
  if (status == null) return '';
  if (status >= 500) return classes.serverError ?? 'error';
  if (status >= 400) return classes.clientError ?? 'client-error';
  return '';
}
