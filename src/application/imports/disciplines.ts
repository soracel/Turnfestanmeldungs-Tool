import type { CsvTable, ImportConfig } from './model';

export function disciplineLabels(value: string, separator: string): string[] {
  return (separator ? value.split(separator) : [value])
    .map((label) => label.trim())
    .filter(Boolean);
}

export function disciplineColumns(table: CsvTable, config: ImportConfig) {
  return Object.entries(config.disciplines).flatMap(([key, role]) => {
    if (role !== 'club' && role !== 'individual') return [];
    const column = Number(key);
    const labels = table.rows.flatMap((row) => disciplineLabels(row[column], config.separator));
    const suggestions = [...new Set(labels)].sort((a, b) => a.localeCompare(b, 'de-CH'));
    return [{ column, role, suggestions }];
  });
}

export function toggleDisciplineLabel(value: string, label: string, separator: string): string {
  if (!separator) return value.trim() === label ? '' : label;
  const current = disciplineLabels(value, separator);
  const next = current.includes(label)
    ? current.filter((item) => item !== label)
    : [...current, label];
  return next.join(separator === '\n' ? separator : `${separator} `);
}
