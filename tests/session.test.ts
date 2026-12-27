import { exportModel, filteredRegistrations } from '../src/application/session/selectors';
import { workbookModel } from '../src/application/session/workbook';
import { describe, expect, it, vi } from 'vitest';
import { createSessionController } from '../src/application/session/controller';
import type { ReadySession } from '../src/application/session/model';
import { parseCsv } from '../src/infrastructure/csv/papa-parser';
import { formatCsv } from '../src/infrastructure/exports/csv';
import { fixtureCsv } from './fixture';
import { referenceDate } from './helpers';
function setup() {
  const writeClipboard = vi.fn(async (text: string) => {
    void text;
  });
  const downloadCsv = vi.fn();
  const controller = createSessionController({
    parseCsv,
    today: () => referenceDate,
    writeClipboard,
    print: vi.fn(),
    downloadWorkbook: vi.fn(),
    downloadCsv,
    formatExport: (model) => model.registrations.map((item) => item.id).join(','),
  });
  const ready = () => {
    const session = controller.getSnapshot().session;
    if (session.stage !== 'ready') throw new Error('Expected ready session');
    return session;
  };
  const load = async () => {
    await controller.importSource({
      name: 'fixture.csv',
      size: fixtureCsv.length,
      demo: true,
      read: async () => fixtureCsv,
    });
    controller.confirmMapping();
  };
  return { controller, ready, load, writeClipboard, downloadCsv };
}
describe('Session commands', () => {
  it('retains a valid session after failed imports and gives new imports new identities', async () => {
    const { controller, ready, load } = setup();
    await load();
    const before = ready();
    await controller.importSource({ name: 'bad.csv', size: 10, read: async () => 'A,B\n' });
    expect(ready()).toBe(before);
    expect(controller.getSnapshot().message?.kind).toBe('parse');
    await load();
    expect(ready().registrations[0].id).not.toBe(before.registrations[0].id);
  });
  it('ignores stale reads after reset and after a newer oversized import', async () => {
    const { controller } = setup();
    let resolve!: (text: string) => void;
    const input = {
      name: 'slow.csv',
      size: 10,
      read: () =>
        new Promise<string>((done) => {
          resolve = done;
        }),
    };
    const pending = controller.importSource(input);
    controller.reset();
    resolve(fixtureCsv);
    await pending;
    expect(controller.getSnapshot().session.stage).toBe('empty');
    const second = controller.importSource(input);
    await controller.importSource({ ...input, size: 11 * 1024 * 1024 });
    resolve(fixtureCsv);
    await second;
    expect(controller.getSnapshot().session.stage).toBe('empty');
    expect(controller.getSnapshot().busy).toBe(false);
  });
  it('isolates categories, preserves surviving manual moves, and invalidates transfer marks', async () => {
    const { controller, ready, load } = setup();
    await load();
    const before = ready();
    controller.markTransferred(before.registrations[0].id, true);
    controller.moveDiscipline('active', 'Fachtest Allround', 2);
    expect(ready().plans.get('masters35')).toBe(before.plans.get('masters35'));
    expect(ready().transferred.size).toBe(0);
    expect(before.plans.get('active')?.manual).toBe(false);
    controller.selectRegistration(before.registrations[4].id, false);
    expect(ready().plans.get('active')?.assignments.get('Fachtest Allround')).toBe(2);
    expect(before.excluded.size).toBe(0);
  });
  it('rejects invalid commands without changing allocations', async () => {
    const { controller, ready, load } = setup();
    await load();
    const plans = ready().plans;
    for (const [category, discipline, part] of [
      ['active', 'Fachtest Allround', 5],
      ['invalid', 'A', 0],
      ['active', 'missing', 0],
    ] as const)
      controller.moveDiscipline(category, discipline, part);
    controller.selectRegistration('missing', false);
    expect(ready().plans).toBe(plans);
    expect(ready().excluded.size).toBe(0);
  });
  it('exports selected records and reports clipboard failures without losing transfer marks', async () => {
    const { controller, ready, load, writeClipboard } = setup();
    await load();
    const [first, second] = ready().registrations;
    controller.selectRegistration(first.id, false);
    controller.markTransferred(second.id, true);
    await controller.copy();
    expect(writeClipboard.mock.calls[0][0].split(',')).not.toContain(first.id);
    writeClipboard.mockRejectedValueOnce(new Error('Denied'));
    await controller.copy();
    expect(controller.getSnapshot().message).toEqual({ kind: 'status', code: 'copy-failed' });
    expect(ready().transferred.has(second.id)).toBe(true);
  });
  it('remapping clears derived state while retaining original input', async () => {
    const { controller, ready, load } = setup();
    await load();
    const before: ReadySession = ready();
    controller.remap();
    expect(controller.getSnapshot().session).toMatchObject({
      stage: 'mapping',
      table: before.table,
    });
    controller.confirmMapping();
    expect(ready().excluded.size).toBe(0);
    expect(ready().overrides.size).toBe(0);
  });
});

it('includes late registrations in review, planning, cards and exports without disturbing existing choices', async () => {
  const { controller, ready, load, downloadCsv } = setup();
  await load();
  const [first, second] = ready().registrations;
  controller.selectRegistration(first.id, false);
  controller.selectDiscipline('active', 'Fachtest Allround', false);
  controller.moveDiscipline('active', 'Pendelstafette', 2);
  controller.moveDiscipline('masters35', 'Fachtest Allround', 1);
  controller.mapCategory('Aktive (Alter offen)', 'active');
  controller.setCardChoice(second.id, 'C');
  controller.markTransferred(second.id, true);
  const before = ready();
  const values = [...before.table.rows[1]];
  values[1] = 'Nora';
  values[9] = 'Pendelstafette, Fachtest Allround, Weitsprung';
  controller.addRegistration(values);
  values[1] = 'Mutated caller';

  const current = ready();
  expect(current.originalTable).toBe(before.originalTable);
  expect(before.table.rows).toHaveLength(6);
  expect(current.table.rows[6][1]).toBe('Nora');
  expect(current.registrations.slice(0, 6).map((row) => row.id)).toEqual(
    before.registrations.map((row) => row.id),
  );
  const added = current.registrations[6];
  expect(added).toMatchObject({ id: `${current.importId}:7`, rowNumber: 7, first: 'Nora' });
  for (const row of [current.registrations[1], added]) {
    expect(row.issues).toContainEqual(expect.objectContaining({ code: 'possible-duplicate' }));
  }
  expect(current.excluded).toEqual(new Set([first.id]));
  expect(current.overrides).toEqual(before.overrides);
  expect(current.cardOverrides).toEqual(before.cardOverrides);
  expect(current.transferred.size).toBe(0);
  const active = current.plans.get('active')?.assignments;
  expect(active?.get('Pendelstafette')).toBe(2);
  expect(active?.has('Weitsprung')).toBe(true);
  expect(active?.has('Fachtest Allround')).toBe(false);
  expect(current.plans.get('masters35')?.assignments.get('Fachtest Allround')).toBe(1);
  const workbook = workbookModel(current);
  expect(workbook.all.at(-1)).toMatchObject({ registration: added, selected: true });
  expect(workbook.festivalCards.rows.at(-1)).toMatchObject({ choice: 'A', manual: false });
  expect(workbook.registrations.at(-1)?.clubDisciplines).toEqual(['Pendelstafette', 'Weitsprung']);
  controller.downloadRegistrations();
  const [table] = downloadCsv.mock.calls[0];
  expect(table.rows).toHaveLength(6);
  expect(table.rows.at(-1)).toEqual(expect.arrayContaining(['Nora', 'Aktive', values[9]]));
  expect(parseCsv(formatCsv(table))).toEqual({ ok: true, table });
});

it('rejects empty or malformed additions and retains distinct editable late rows across remapping', async () => {
  const { controller, ready, load } = setup();
  await load();
  const before = ready();
  controller.addRegistration(['too short']);
  controller.addRegistration(before.table.headers.map(() => '  '));
  expect(ready()).toBe(before);
  const values = before.table.headers.map(() => '');
  values[before.config.mapping.first] = 'Alva';
  controller.addRegistration(values);
  controller.addRegistration(values);
  const [first, second] = ready().registrations.slice(6);
  expect(first.id).not.toBe(second.id);
  expect(first.club).toBe('open');
  expect(first.issues).toContainEqual(expect.objectContaining({ code: 'missing-name' }));
  values[before.config.mapping.last] = 'Beispiel';
  controller.editRegistration(first.id, values);
  controller.remap();
  controller.confirmMapping();
  expect(ready().registrations[6]).toMatchObject({ id: first.id, name: 'Alva Beispiel' });
  expect(ready().registrations[7]).toMatchObject({ id: second.id, name: 'Alva' });
  expect(ready().originalTable).toBe(before.originalTable);
  expect(filteredRegistrations(ready(), '', 'late').map((row) => row.id)).toEqual([
    second.id,
    first.id,
  ]);
});

it('reimports selected late registrations in the original CSV format as ordinary rows', async () => {
  const { controller, ready, load, downloadCsv } = setup();
  await load();
  const { table, config } = ready();
  const values = table.headers.map(() => '');
  values[config.mapping.first] = 'Elin';
  values[config.mapping.last] = 'Beispiel';
  values[config.mapping.club] = 'Ja';
  values[config.mapping.category] = '35+';
  values[10] = 'Weitsprung, Pendelstafette';
  controller.addRegistration(values);
  controller.addRegistration(values);
  controller.selectRegistration(ready().registrations[7].id, false);
  controller.downloadRegistrations();
  const [exported, name] = downloadCsv.mock.calls[0];
  expect(exported.headers).toEqual(table.headers);
  expect(exported.rows).toEqual([...table.rows, values]);
  const csv = formatCsv(exported);
  await controller.importSource({ name, size: csv.length, read: async () => csv });
  controller.configure(config);
  controller.confirmMapping();
  expect(ready().registrations[6]).toMatchObject({
    name: 'Elin Beispiel',
    clubDisciplines: ['Weitsprung', 'Pendelstafette'],
  });
  expect(filteredRegistrations(ready(), '', 'late')).toHaveLength(0);
});

it('revalidates edits across records, retains identity and exclusions, and reconciles manual plans', async () => {
  const { controller, ready, load } = setup();
  await load();
  const before = ready();
  const duplicate = before.registrations[4];
  controller.selectRegistration(duplicate.id, false);
  controller.moveDiscipline('active', 'Fachtest Allround', 2);
  controller.markTransferred(before.registrations[0].id, true);
  const values = [...before.table.rows[4]];
  values[1] = 'Anna';
  values[4] = 'anna@example.com';
  values[9] = 'Weitsprung';
  controller.editRegistration(duplicate.id, values);
  expect(ready().registrations[4]).toMatchObject({ id: duplicate.id, first: 'Anna' });
  expect(ready().registrations[0].issues.some((issue) => issue.code === 'possible-duplicate')).toBe(
    false,
  );
  expect(ready().excluded.has(duplicate.id)).toBe(true);
  expect(ready().transferred.size).toBe(0);
  expect(ready().plans.get('active')?.assignments.get('Fachtest Allround')).toBe(2);
  expect(ready().plans.get('active')?.assignments.has('Weitsprung')).toBe(false);
  expect(ready().originalTable.rows[4][1]).toBe('Mia');
  expect(before.table.rows[4][1]).toBe('Mia');
  values[1] = 'Mutated caller';
  expect(ready().table.rows[4][1]).toBe('Anna');
  controller.selectRegistration(duplicate.id, true);
  expect(ready().plans.get('active')?.assignments.has('Weitsprung')).toBe(true);
});
it('round-trips corrected selected rows, duplicate headers, empty cells and category overrides', async () => {
  const { controller, ready, load, downloadCsv } = setup();
  await load();
  const before = ready();
  const values = [...before.table.rows[0]];
  values[1] = 'Mia, "Test"';
  values[13] = 'LA\nWeitere Angabe';
  controller.editRegistration(before.registrations[0].id, values);
  controller.selectRegistration(before.registrations[4].id, false);
  controller.mapCategory('Aktive (Alter offen)', 'masters35');
  controller.downloadRegistrations();
  const [table, filename] = downloadCsv.mock.calls[0];
  expect(filename).toBe('anmeldungen-bereinigt.csv');
  expect(table.headers).toEqual(before.table.headers);
  expect(table.rows).toHaveLength(5);
  const csv = formatCsv(table);
  expect(parseCsv(csv)).toEqual({ ok: true, table });
  await controller.importSource({
    name: filename,
    size: csv.length,
    demo: true,
    read: async () => csv,
  });
  controller.confirmMapping();
  expect(ready().registrations).toHaveLength(5);
  expect(ready().registrations[0]).toMatchObject({
    first: 'Mia, "Test"',
    brevet: 'LA\nWeitere Angabe',
    category: '35+',
  });
  expect(ready().registrations[0].clubDisciplines).toEqual(before.registrations[0].clubDisciplines);
});
it('rejects invalid edits and empty exports and reports failed downloads without changing data', async () => {
  const { controller, ready, load, downloadCsv } = setup();
  await load();
  const before = ready();
  controller.editRegistration('missing', before.table.rows[0]);
  controller.editRegistration(before.registrations[0].id, ['short']);
  expect(ready()).toBe(before);
  downloadCsv.mockImplementationOnce(() => {
    throw new Error('Failed');
  });
  controller.downloadRegistrations();
  expect(controller.getSnapshot().message).toEqual({ kind: 'status', code: 'download-failed' });
  expect(ready()).toBe(before);
  for (const registration of before.registrations)
    controller.selectRegistration(registration.id, false);
  controller.downloadRegistrations();
  expect(downloadCsv).toHaveBeenCalledTimes(1);
});

it('preserves a corrected record with all cells cleared through CSV serialization', async () => {
  const { controller, ready, load, downloadCsv } = setup();
  await load();
  controller.editRegistration(
    ready().registrations[0].id,
    ready().table.headers.map(() => ''),
  );
  controller.downloadRegistrations();
  const [table] = downloadCsv.mock.calls[0];
  expect(parseCsv(formatCsv(table))).toEqual({ ok: true, table });
});

it('preserves card choices through selection and clears stale choices after edits and remapping', async () => {
  const { controller, ready, load } = setup();
  await load();
  const id = ready().registrations[0].id;
  const otherId = ready().registrations[1].id;
  controller.setCardChoice(id, 'B');
  controller.setCardChoice(otherId, 'C');
  const previous = ready();
  controller.selectRegistration(id, false);
  expect(ready().cardOverrides.get(id)).toBe('B');
  controller.selectRegistration(id, true);
  expect(ready().cardOverrides.get(id)).toBe('B');
  controller.setCardChoice(id, 'invalid');
  expect(ready().cardOverrides.get(id)).toBe('B');
  const values = [...ready().table.rows[0]];
  values[1] = 'New name';
  controller.editRegistration(id, values);
  expect(ready().cardOverrides.has(id)).toBe(false);
  expect(ready().cardOverrides.get(otherId)).toBe('C');
  expect(previous.cardOverrides.get(id)).toBe('B');
  controller.setCardChoice(otherId, 'auto');
  expect(ready().cardOverrides.has(otherId)).toBe(false);
  controller.setCardChoice(id, 'B');
  controller.remap();
  controller.confirmMapping();
  expect(ready().cardOverrides.size).toBe(0);
});

it('removes category disciplines from planning and exports while preserving source and surviving moves', async () => {
  const { controller, ready, load } = setup();
  await load();
  const before = ready();
  controller.moveDiscipline('active', 'Pendelstafette', 2);
  controller.markTransferred(before.registrations[0].id, true);
  controller.selectDiscipline('active', 'Fachtest Allround', false);
  expect(ready().plans.get('masters35')).toBe(before.plans.get('masters35'));
  expect(ready().plans.get('active')?.assignments.has('Fachtest Allround')).toBe(false);
  expect(ready().plans.get('active')?.assignments.get('Pendelstafette')).toBe(2);
  expect(ready().transferred.size).toBe(0);
  expect(ready().table).toBe(before.table);
  expect(ready().registrations).toBe(before.registrations);
  const model = exportModel(ready());
  expect(model.boards[0].disciplines.map((item) => item.name)).toEqual(['Pendelstafette']);
  expect(model.registrations[0].clubDisciplines).toEqual(['Pendelstafette']);
  expect(model.registrations[2].clubDisciplines).toContain('Fachtest Allround');
  controller.selectRegistration(before.registrations[4].id, false);
  controller.selectRegistration(before.registrations[4].id, true);
  controller.optimiseCategory('active');
  expect(ready().plans.get('active')?.assignments.has('Fachtest Allround')).toBe(false);
  controller.selectDiscipline('active', 'Pendelstafette', false);
  expect(exportModel(ready()).boards[0].participantCount).toBe(0);
  expect(ready().plans.get('active')?.assignments.size).toBe(0);
  controller.selectDiscipline('active', 'Fachtest Allround', true);
  expect(ready().plans.get('active')?.assignments.has('Fachtest Allround')).toBe(true);
  controller.remap();
  controller.confirmMapping();
  expect(ready().excludedDisciplines.size).toBe(0);
});

it('restores the entire planning session from a serialized CSV without mapping again', async () => {
  const { controller, ready, load, downloadCsv } = setup();
  await load();
  const first = ready().registrations[0];
  const values = [...ready().table.rows[0]];
  values[1] = 'Edited, "Name"\nSecond line';
  controller.editRegistration(first.id, values);
  controller.mapCategory('Aktive (Alter offen)', 'active');
  controller.selectRegistration(ready().registrations[3].id, false);
  controller.selectDiscipline('active', 'Pendelstafette', false);
  controller.moveDiscipline('active', 'Fachtest Allround', 2);
  controller.moveDiscipline('masters35', 'Fachtest Allround', 1);
  controller.setCardChoice(first.id, 'C');
  controller.setCardChoice(ready().registrations[3].id, 'none');
  controller.markTransferred(first.id, true);
  const before = ready();
  controller.downloadPlanning();
  const saved = formatCsv(downloadCsv.mock.calls[0][0]);
  controller.reset();
  await controller.importSource({ name: 'saved.csv', size: saved.length, read: async () => saved });
  const after = ready();
  expect(after.cardOverrides.get(after.registrations[0].id)).toBe('C');
  expect(after.cardOverrides.get(after.registrations[3].id)).toBe('none');
  expect(after.config).toEqual(before.config);
  expect(after.table).toEqual(before.table);
  expect(after.originalTable).toEqual(before.originalTable);
  expect(after.overrides).toEqual(before.overrides);
  expect(after.excludedDisciplines).toEqual(before.excludedDisciplines);
  expect(after.plans.get('active')?.assignments).toEqual(before.plans.get('active')?.assignments);
  expect(after.plans.get('masters35')?.assignments).toEqual(
    before.plans.get('masters35')?.assignments,
  );
  expect(after.excluded.has(after.registrations[3].id)).toBe(true);
  expect(after.transferred.has(after.registrations[0].id)).toBe(true);
  expect(after.registrations[0].id).not.toBe(first.id);
  controller.moveDiscipline('active', 'Fachtest Allround', 0);
  expect(ready().transferred.size).toBe(0);
});

it('saves and restores a session even when every registration is excluded', async () => {
  const { controller, ready, load, downloadCsv } = setup();
  await load();
  for (const registration of ready().registrations)
    controller.selectRegistration(registration.id, false);
  controller.downloadPlanning();
  const saved = formatCsv(downloadCsv.mock.calls[0][0]);
  await controller.importSource({ name: 'saved.csv', size: saved.length, read: async () => saved });
  expect(ready().excluded.size).toBe(ready().registrations.length);
});

it('accepts earlier planning snapshots without a late registration count', async () => {
  const { controller, ready, load, downloadCsv } = setup();
  await load();
  const before = ready();
  controller.downloadPlanning();
  const [snapshot] = downloadCsv.mock.calls[0];
  const payload = JSON.parse(snapshot.rows[0][2]);
  delete payload.lateRegistrationCount;
  const saved = formatCsv({
    headers: snapshot.headers,
    rows: [['session', '1', JSON.stringify(payload)]],
  });
  await controller.importSource({ name: 'saved.csv', size: saved.length, read: async () => saved });
  expect(ready().importId).not.toBe(before.importId);
  expect(ready().table).toEqual(before.table);
  expect(filteredRegistrations(ready(), '', 'late')).toHaveLength(0);
});

it.each(['version', 'json', 'mapping', 'part', 'row-reference', 'late-count'])(
  'rejects invalid snapshot %s without replacing the session',
  async (fault) => {
    const { controller, ready, load, downloadCsv } = setup();
    await load();
    controller.downloadPlanning();
    const snapshot = downloadCsv.mock.calls[0][0];
    const payload = JSON.parse(snapshot.rows[0][2]);
    if (fault === 'mapping') payload.config.mapping.first = 999;
    if (fault === 'part') payload.plans[0][1].assignments[0][1] = 8;
    if (fault === 'row-reference') payload.excluded = [999];
    if (fault === 'late-count') payload.lateRegistrationCount = 1;
    const saved = formatCsv({
      headers: snapshot.headers,
      rows: [
        [
          'session',
          fault === 'version' ? '2' : '1',
          fault === 'json' ? '{' : JSON.stringify(payload),
        ],
      ],
    });
    const before = ready();
    await controller.importSource({ name: 'bad.csv', size: saved.length, read: async () => saved });
    expect(ready()).toBe(before);
    expect(controller.getSnapshot().message).toEqual({ kind: 'status', code: 'planning-invalid' });
  },
);
