import type { DataItem } from 'vis-timeline';
import { buildTimelineCsv, escapeCsv, TimelineExportHeaders } from './timeline-export';

const headers: TimelineExportHeaders = { id: 'Id', label: 'Libellé', start: 'Début', end: 'Fin', group: 'Groupe', type: 'Type' };

describe('timeline-export', () => {
  it('échappe guillemets, virgules et retours à la ligne', () => {
    expect(escapeCsv('a,b')).toBe('"a,b"');
    expect(escapeCsv('dit "oui"')).toBe('"dit ""oui"""');
    expect(escapeCsv(null)).toBe('');
    expect(escapeCsv(12)).toBe('12');
  });

  it("neutralise l'injection de formules sans toucher aux nombres", () => {
    expect(escapeCsv('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(escapeCsv('+1')).toBe("'+1");
    expect(escapeCsv('-cmd')).toBe("'-cmd");
    expect(escapeCsv('@x')).toBe("'@x");
    expect(escapeCsv('=1,2')).toBe('"\'=1,2"');
    expect(escapeCsv(-5)).toBe('-5');
    expect(escapeCsv('2024-01-01T00:00:00.000Z')).toBe('2024-01-01T00:00:00.000Z');
  });

  it('exporte les colonnes par défaut (libellé sans HTML, nom de lane, type)', () => {
    const items: DataItem[] = [
      { id: 1, content: '<b>Build</b>, v2', start: new Date('2024-01-01T10:00:00Z'), end: new Date('2024-01-01T11:00:00Z'), group: 'ci' },
      { id: 2, content: 'Alerte', start: '2024-01-01T12:00:00Z' },
    ];
    const csv = buildTimelineCsv({
      items,
      rows: new Map(),
      types: new Map([[1, 'build']]),
      groupLabels: new Map([['ci', 'Pipeline CI']]),
      headers,
    });
    expect(csv.split('\n')).toEqual([
      'Id,Libellé,Début,Fin,Groupe,Type',
      '1,"Build , v2",2024-01-01T10:00:00.000Z,2024-01-01T11:00:00.000Z,Pipeline CI,build',
      '2,Alerte,2024-01-01T12:00:00Z,,,',
    ]);
  });

  it('utilise les colonnes fournies sur les lignes sources', () => {
    const csv = buildTimelineCsv({
      items: [{ id: 'a', content: 'x', start: 0 }],
      rows: new Map([['a', { name: 'Alpha', owner: 'me' }]]),
      types: new Map(),
      groupLabels: new Map(),
      columns: [{ header: 'Nom', value: r => r.name }, { header: 'Responsable', value: r => r.owner }],
      headers,
    });
    expect(csv).toBe('Nom,Responsable\nAlpha,me');
  });
});
