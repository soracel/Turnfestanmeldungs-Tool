import { useMemo } from 'react';
import {
  disciplineColumns,
  disciplineLabels,
  toggleDisciplineLabel,
} from '../../../application/imports/disciplines';
import type { ImportField } from '../../../application/imports/model';
import type { ReadySession } from '../../../application/session/model';
import { answerLabels, categoryLabels, disciplineHint, fieldLabels } from '../../messages/de-CH';
import styles from './registration-editor.module.css';

const answers = [answerLabels.yes, answerLabels.no];
const categories = [categoryLabels.active, categoryLabels.masters35];

export function LateRegistrationFields({
  session,
  values,
  onChange,
}: {
  session: ReadySession;
  values: readonly string[];
  onChange: (column: number, value: string) => void;
}) {
  const { table, config } = session;
  const { mapping, separator } = config;
  const disciplines = useMemo(() => disciplineColumns(table, config), [table, config]);
  const mapped = new Set([...Object.values(mapping), ...disciplines.map((item) => item.column)]);
  const extra = table.headers.map((_, column) => column).filter((column) => !mapped.has(column));

  function field(name: ImportField, options?: readonly string[]) {
    const column = mapping[name];
    return (
      <label>
        {fieldLabels[name]}
        {options ? (
          <select value={values[column]} onChange={(event) => onChange(column, event.target.value)}>
            <option value="">{answerLabels.open}</option>
            {options.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        ) : (
          <input
            inputMode={name === 'email' ? 'email' : 'text'}
            placeholder={name === 'birth' ? 'TT.MM.JJJJ' : undefined}
            value={values[column]}
            onChange={(event) => onChange(column, event.target.value)}
          />
        )}
      </label>
    );
  }

  return (
    <>
      <p>
        Du kannst fehlende Angaben später ergänzen. Mit «Planung speichern (CSV)» behältst du auch
        die Kennzeichnung als Nachmeldung.
      </p>
      {session.transferred.size > 0 && (
        <p className="inline-warning">
          Beim Hinzufügen werden alle Häkchen unter «Contest vorbereiten» zurückgesetzt.
        </p>
      )}
      <div className={`${styles.fields} ${styles.compact}`}>
        {field('first')}
        {field('last')}
        {field('birth')}
        {field('email')}
      </div>
      <h3>Wettkämpfe</h3>
      <div className={`${styles.fields} ${styles.compact}`}>
        {field('club', answers)}
        {field('category', categories)}
        {field('individual', answers)}
        {field('apparatus')}
      </div>
      {disciplines.length > 0 && (
        <>
          <p>Wähle Disziplinen aus oder trage sie direkt ein. {disciplineHint(separator)}</p>
          <div className={styles.fields}>
            {disciplines.map(({ column, role, suggestions }) => {
              const selected = disciplineLabels(values[column], separator);
              const label = `Disziplinen ${fieldLabels[role]} · Spalte ${column + 1}`;
              return (
                <div key={column} role="group" aria-label={label}>
                  <label>
                    {label}
                    <textarea
                      rows={2}
                      value={values[column]}
                      onChange={(event) => onChange(column, event.target.value)}
                    />
                  </label>
                  <div className={styles.suggestions}>
                    {suggestions.map((name) => (
                      <button
                        type="button"
                        key={name}
                        aria-pressed={selected.includes(name)}
                        onClick={() =>
                          onChange(column, toggleDisciplineLabel(values[column], name, separator))
                        }
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
      <h3>Organisation</h3>
      <div className={`${styles.fields} ${styles.compact}`}>
        {field('overnight', answers)}
        {field('judge', answers)}
        {field('brevet')}
      </div>
      {extra.length > 0 && (
        <details className={styles.extra}>
          <summary>Weitere CSV-Spalten (optional)</summary>
          <div className={styles.fields}>
            {extra.map((column) => (
              <label key={column}>
                {column + 1}. {table.headers[column]}
                <textarea
                  rows={2}
                  value={values[column]}
                  onChange={(event) => onChange(column, event.target.value)}
                />
              </label>
            ))}
          </div>
        </details>
      )}
    </>
  );
}
