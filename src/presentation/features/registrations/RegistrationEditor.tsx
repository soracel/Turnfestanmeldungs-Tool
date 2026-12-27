import { useEffect, useId, useRef, useState } from 'react';
import type { Registration } from '../../../domain/registration/model';
import type { ReadySession } from '../../../application/session/model';
import { canAddRegistration } from '../../../application/session/selectors';
import { useServices } from '../../app/context';
import { disciplineHint, registrationName } from '../../messages/de-CH';
import { LateRegistrationFields } from './LateRegistrationFields';
import styles from './registration-editor.module.css';

interface EditorProps {
  session: ReadySession;
  registration?: Registration;
  onAdded?: () => void;
}

function SourceFields({
  registration,
  session,
  values,
  onChange,
}: {
  registration: Registration;
  session: ReadySession;
  values: readonly string[];
  onChange: (column: number, value: string) => void;
}) {
  const editorId = useId();
  const original = session.originalTable.rows[registration.rowNumber - 1];
  const roles = {
    club: 'Vereinswettkampf',
    individual: 'Einzelwettkampf',
    ignore: 'Nicht ausgewertet',
    unassigned: 'Nicht zugeordnet',
  };
  return (
    <>
      <p>
        Leere oder unbekannte Angaben bleiben erlaubt und werden weiterhin geprüft.{' '}
        {disciplineHint(session.config.separator)}
      </p>
      <div className={styles.fields}>
        {session.table.headers.map((header, column) => {
          const role = session.config.disciplines[column];
          return (
            <label key={column}>
              <span id={`${editorId}-${column}`}>
                {column + 1}. {header}
                {role ? ` · ${roles[role]}` : ''}
              </span>
              <textarea
                aria-labelledby={`${editorId}-${column}`}
                rows={2}
                value={values[column]}
                onChange={(event) => onChange(column, event.target.value)}
              />
              {original && original[column] !== values[column] && (
                <small>Beim Import: {original[column] || 'Leer'}</small>
              )}
            </label>
          );
        })}
      </div>
    </>
  );
}

function EditorDialog({
  registration,
  session,
  onAdded,
  onClose,
}: EditorProps & { onClose: () => void }) {
  const { controller } = useServices();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [values, setValues] = useState(() =>
    registration
      ? [...session.table.rows[registration.rowNumber - 1]]
      : session.table.headers.map(() => ''),
  );
  useEffect(() => {
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLElement>('input, textarea')?.focus();
  }, []);
  function changeValue(column: number, value: string) {
    setValues((previous) => previous.map((cell, index) => (index === column ? value : cell)));
  }
  function close() {
    dialog.current?.close();
    onClose();
  }
  function save() {
    if (registration) {
      controller.editRegistration(registration.id, values);
    } else {
      if (!controller.addRegistration(values)) return;
      onAdded?.();
    }
    close();
  }
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <div className={styles.content}>
          <h2 id={titleId}>
            {registration
              ? `Anmeldung bearbeiten · ${registrationName(registration)}`
              : 'Nachmeldung erfassen'}
          </h2>
          {registration ? (
            <SourceFields
              registration={registration}
              session={session}
              values={values}
              onChange={changeValue}
            />
          ) : (
            <LateRegistrationFields session={session} values={values} onChange={changeValue} />
          )}
        </div>
        <div className={`actions ${styles.footer}`}>
          <button type="button" className="button secondary" onClick={close}>
            Abbrechen
          </button>
          <button
            type="submit"
            className="button primary"
            disabled={!registration && !canAddRegistration(session, values)}
          >
            {registration ? 'Änderungen speichern' : 'Nachmeldung hinzufügen'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function RegistrationEditor(props: EditorProps) {
  const { registration } = props;
  const [editing, setEditing] = useState(false);
  return (
    <>
      <button
        className={registration ? 'button secondary' : 'button primary'}
        aria-label={
          registration
            ? `${registrationName(registration)} Datensatz ${registration.rowNumber} bearbeiten`
            : undefined
        }
        onClick={() => setEditing(true)}
      >
        {registration ? 'Bearbeiten' : 'Nachmeldung erfassen'}
      </button>
      {editing && <EditorDialog {...props} onClose={() => setEditing(false)} />}
    </>
  );
}
