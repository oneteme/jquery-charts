import { TableColumnProvider, TableExportConfig } from '../jquery-table.model';

/**
 * ExportManager
 *
 * Encapsule l'export CSV : construction du fichier BOM/UTF-8, échappement et déclenchement du téléchargement.
 * Aucune dépendance Angular — indépendant du cycle de vie du composant.
 */
export class ExportManager<T> {
  constructor(
    private readonly getRows: () => T[],
    private readonly getColumns: () => TableColumnProvider<T>[],
    private readonly getConfig: () => TableExportConfig<T> | undefined,
    private readonly resolveCellValue: (col: TableColumnProvider<T>, row: T, index: number) => any,
  ) {}

  export(): void {
    const cfg = this.getConfig();
    if (!cfg?.enabled) return;
    const rows    = this.getRows();
    const columns = this.getColumns();
    const baseName = cfg.filename || 'export';
    const filename = baseName.toLowerCase().endsWith('.csv') ? baseName : baseName + '.csv';

    const header = columns.map(c => this._csvEscape(c.header || c.key)).join(',');
    const lines = rows.map((row, idx) => {
      if (cfg.transform) {
        const t = cfg.transform(row);
        return columns.map(c => this._csvEscape(t[c.key])).join(',');
      }
      return columns.map(c => this._csvEscape(this.resolveCellValue(c, row, idx))).join(',');
    });

    // BOM UTF-8 pour une ouverture correcte sous Excel
    const blob = new Blob(['\uFEFF' + [header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  /**
   * Les textes pouvant être interprétés comme une formule par un tableur (`=`, `+`, `-`, `@`, tabulation, retour chariot)
   * sont préfixés d'une apostrophe (injection CSV) ; les nombres ne sont jamais modifiés.
   */
  private _csvEscape(value: unknown): string {
    let text = value == null ? '' : String(value);
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = "'" + text;
    if (text.includes(',') || text.includes('"') || text.includes('\n') || text.includes('\r')) {
      return '"' + text.replaceAll('"', '""') + '"';
    }
    return text;
  }
}
