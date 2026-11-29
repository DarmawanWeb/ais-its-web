import Papa from 'papaparse';

/**
 * Text cells that spreadsheet programs would run as formulas (CSV/formula injection): the same
 * rule as the services' CSV exports (notification `FORMULA_PREFIX`, auth audit log, emission).
 * Such a cell gets a leading `'`. Numbers and booleans are never escaped, so pass coordinates and
 * other figures as numbers (`-6.2`, not `'-6.2'`).
 */
export const CSV_FORMULA_PREFIX = /^[=+\-@\t\r]/;

/** Serializes rows to CSV text (header row from the keys of the first row), formula-safe. */
export function toCsv(rows: readonly Record<string, unknown>[]): string {
  return Papa.unparse(rows as Record<string, unknown>[], {
    quotes: false,
    escapeFormulae: CSV_FORMULA_PREFIX,
  });
}

/**
 * Downloads rows as a CSV file (UTF-8 with BOM so Excel opens Indonesian text correctly). Text
 * cells starting with `=`, `+`, `-`, `@`, TAB or CR are neutralised (see `CSV_FORMULA_PREFIX`).
 *
 *   downloadCsv('vessels.csv', vessels.map((v) => ({ MMSI: v.mmsi, Name: v.name })));
 */
export function downloadCsv(filename: string, rows: readonly Record<string, unknown>[]): void {
  const blob = new Blob(['﻿', toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
