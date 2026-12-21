import type { INestApplication } from '@nestjs/common';
import { DataSource, type QueryRunner } from 'typeorm';
import { createTestApp, resetDatabase, type Gql, type GqlResult } from './setup';

const PASSWORD = 'correct horse battery staple';
const code = (r: GqlResult): string | undefined => r.errors?.[0]?.extensions?.code;

const SIGN_UP = `mutation($input: SignUpInput!) { signUp(input: $input) { token } }`;
const CREATE_CLIENT = `mutation($input: CreateClientInput!) { createClient(input: $input) { id } }`;
const ADD_NOTE = `mutation($clientId: ID!, $body: String!) { addNote(clientId: $clientId, body: $body) { id body createdAt } }`;
const DELETE_NOTE = `mutation($id: ID!) { deleteNote(id: $id) }`;
const ADD_TASK = `mutation($input: AddTaskInput!) { addTask(input: $input) { id title dueDate doneAt } }`;
const SET_DONE = `mutation($id: ID!, $done: Boolean!) { setTaskDone(id: $id, done: $done) { id doneAt } }`;
const DELETE_TASK = `mutation($id: ID!) { deleteTask(id: $id) }`;
const READ = `query($id: ID!, $limit: Int) { client(id: $id) { notes(limit: $limit) { id body }
  tasks { id title dueDate doneAt } overdueTasks { id title } } }`;
const LIST_OVERDUE = `{ clients { id overdueTasks { id } } }`;

/** YYYY-MM-DD, `offset` days from today in UTC. */
function day(offset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

describe('client notes and tasks (e2e)', () => {
  let app: INestApplication;
  let gql: Gql;
  let ipSeq = 0;
  let tokenA: string;
  let tokenB: string;
  let clientA: string;

  const signUp = async (email: string): Promise<string> => {
    ipSeq += 1;
    const r = await gql(SIGN_UP, { input: { email, name: 'Test Advisor', password: PASSWORD } }, undefined, {
      'X-Forwarded-For': `10.9.0.${ipSeq}`,
    });
    return r.data.signUp.token;
  };
  const createClient = async (email: string, token = tokenA): Promise<string> =>
    (await gql(CREATE_CLIENT, { input: { name: 'Client', email } }, token)).data.createClient.id;
  const addTask = (title: string, dueDate: string, token = tokenA, clientId = clientA) =>
    gql(ADD_TASK, { input: { clientId, title, dueDate } }, token);

  beforeAll(async () => {
    ({ app, gql } = await createTestApp({ TRUST_PROXY: 'true', DEMO_MODE: 'false', FMP_API_KEY: '' }));
  });
  afterAll(async () => app?.close());
  beforeEach(async () => {
    await resetDatabase();
    tokenA = await signUp('a@example.com');
    tokenB = await signUp('b@example.com');
    clientA = await createClient('ay@example.com');
  });

  it('adds, lists (newest first, with a limit) and deletes notes', async () => {
    const first = await gql(ADD_NOTE, { clientId: clientA, body: '  Met about college fund.  ' }, tokenA);
    expect(first.errors).toBeUndefined();
    expect(first.data.addNote.body).toBe('Met about college fund.'); // trimmed
    const second = await gql(ADD_NOTE, { clientId: clientA, body: 'Second note' }, tokenA);

    const read = await gql(READ, { id: clientA }, tokenA);
    expect(read.data.client.notes.map((n: { body: string }) => n.body)).toEqual(['Second note', 'Met about college fund.']);
    const limited = await gql(READ, { id: clientA, limit: 1 }, tokenA);
    expect(limited.data.client.notes).toHaveLength(1);
    expect(limited.data.client.notes[0].id).toBe(second.data.addNote.id);
    expect(code(await gql(READ, { id: clientA, limit: 0 }, tokenA))).toBe('BAD_USER_INPUT');
    expect(code(await gql(READ, { id: clientA, limit: 201 }, tokenA))).toBe('BAD_USER_INPUT');

    expect((await gql(DELETE_NOTE, { id: first.data.addNote.id }, tokenA)).data.deleteNote).toBe(true);
    const after = await gql(READ, { id: clientA }, tokenA);
    expect(after.data.client.notes).toHaveLength(1);
  });

  it('rejects empty, blank and over-long note bodies', async () => {
    expect(code(await gql(ADD_NOTE, { clientId: clientA, body: '' }, tokenA))).toBe('BAD_USER_INPUT');
    expect(code(await gql(ADD_NOTE, { clientId: clientA, body: '   ' }, tokenA))).toBe('BAD_USER_INPUT');
    expect(code(await gql(ADD_NOTE, { clientId: clientA, body: 'x'.repeat(2001) }, tokenA))).toBe('BAD_USER_INPUT');
    const ok = await gql(ADD_NOTE, { clientId: clientA, body: 'x'.repeat(2000) }, tokenA);
    expect(ok.errors).toBeUndefined();
  });

  it('only yesterday is overdue; today and tomorrow are not; done tasks leave overdue', async () => {
    const yesterday = await addTask('Call back', day(-1));
    expect(yesterday.errors).toBeUndefined();
    await addTask('Due today', day(0));
    await addTask('Due tomorrow', day(1));

    const read = await gql(READ, { id: clientA }, tokenA);
    expect(read.data.client.overdueTasks.map((t: { title: string }) => t.title)).toEqual(['Call back']);
    expect(read.data.client.tasks.map((t: { title: string }) => t.title)).toEqual(['Call back', 'Due today', 'Due tomorrow']);

    const done = await gql(SET_DONE, { id: yesterday.data.addTask.id, done: true }, tokenA);
    expect(done.data.setTaskDone.doneAt).not.toBeNull();
    const after = await gql(READ, { id: clientA }, tokenA);
    expect(after.data.client.overdueTasks).toEqual([]);
    // open tasks first by due date, then done tasks
    expect(after.data.client.tasks.map((t: { title: string }) => t.title)).toEqual(['Due today', 'Due tomorrow', 'Call back']);

    const reopened = await gql(SET_DONE, { id: yesterday.data.addTask.id, done: false }, tokenA);
    expect(reopened.data.setTaskDone.doneAt).toBeNull();
    expect((await gql(READ, { id: clientA }, tokenA)).data.client.overdueTasks).toHaveLength(1);

    expect((await gql(DELETE_TASK, { id: yesterday.data.addTask.id }, tokenA)).data.deleteTask).toBe(true);
    expect((await gql(READ, { id: clientA }, tokenA)).data.client.tasks).toHaveLength(2);
  });

  it('validates task title and due date', async () => {
    expect(code(await addTask('   ', day(1)))).toBe('BAD_USER_INPUT');
    expect(code(await addTask('x'.repeat(201), day(1)))).toBe('BAD_USER_INPUT');
    expect((await addTask('x'.repeat(200), day(1))).errors).toBeUndefined();
    for (const bad of ['2026-02-30', '2026-2-3', '2026-13-01', 'tomorrow', '1999-12-31', '2101-01-01', '2026-01-01T00:00:00Z']) {
      const r = await addTask('Bad date', bad);
      expect(code(r)).toBe('BAD_USER_INPUT');
    }
    const r = await addTask('Bad date', '2026-02-30');
    expect(JSON.stringify(r.errors)).toContain('Due date must be a real date between 2000-01-01 and 2100-12-31.');
    expect((await addTask('Edge', '2000-01-01')).errors).toBeUndefined();
    expect((await addTask('Edge', '2100-12-31')).errors).toBeUndefined();
    expect((await addTask('Leap', '2028-02-29')).errors).toBeUndefined();
    expect(code(await addTask('Not leap', '2027-02-29'))).toBe('BAD_USER_INPUT');
  });

  it('another advisor gets NOT_FOUND on every mutation and sees nothing', async () => {
    const note = (await gql(ADD_NOTE, { clientId: clientA, body: 'Private' }, tokenA)).data.addNote.id;
    const task = (await addTask('Private task', day(-1))).data.addTask.id;

    expect(code(await gql(ADD_NOTE, { clientId: clientA, body: 'Hi' }, tokenB))).toBe('NOT_FOUND');
    expect(code(await addTask('Hi', day(1), tokenB))).toBe('NOT_FOUND');
    expect(code(await gql(DELETE_NOTE, { id: note }, tokenB))).toBe('NOT_FOUND');
    expect(code(await gql(SET_DONE, { id: task, done: true }, tokenB))).toBe('NOT_FOUND');
    expect(code(await gql(DELETE_TASK, { id: task }, tokenB))).toBe('NOT_FOUND');
    expect(code(await gql(READ, { id: clientA }, tokenB))).toBe('NOT_FOUND');
    // unknown ids are NOT_FOUND too, malformed ids are rejected
    expect(code(await gql(DELETE_NOTE, { id: '00000000-0000-4000-8000-000000000000' }, tokenA))).toBe('NOT_FOUND');
    expect(code(await gql(DELETE_NOTE, { id: 'nope' }, tokenA))).toBe('BAD_USER_INPUT');

    const still = await gql(READ, { id: clientA }, tokenA);
    expect(still.data.client.notes).toHaveLength(1);
    expect(still.data.client.tasks).toHaveLength(1);
    expect(still.data.client.tasks[0].doneAt).toBeNull();
  });

  /** Holds the client row lock in the test, starts a mutation that waits on it, runs `work`, then commits. */
  const withClientLocked = async (during: () => Promise<GqlResult>, work: (qr: QueryRunner) => Promise<void>) => {
    const qr = app.get(DataSource).createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    await qr.query(`SELECT 1 FROM "client" WHERE "id" = $1 FOR UPDATE`, [clientA]);
    const pending = during();
    await new Promise((r) => setTimeout(r, 400)); // let the mutation reach the lock
    await work(qr);
    await qr.commitTransaction();
    await qr.release();
    return pending;
  };

  it('a task deleted while setTaskDone waits on the lock is NOT_FOUND and is not re-created', async () => {
    const id = (await addTask('Call', day(5))).data.addTask.id;
    const r = await withClientLocked(
      () => gql(SET_DONE, { id, done: true }, tokenA),
      async (qr) => {
        await qr.query(`DELETE FROM "client_task" WHERE "id" = $1`, [id]);
      },
    );
    expect(code(r)).toBe('NOT_FOUND');
    expect(await app.get(DataSource).query(`SELECT 1 FROM "client_task" WHERE "id" = $1`, [id])).toHaveLength(0);
  });

  it('a note deleted while deleteNote waits on the lock is NOT_FOUND', async () => {
    const id = (await gql(ADD_NOTE, { clientId: clientA, body: 'x' }, tokenA)).data.addNote.id;
    const r = await withClientLocked(
      () => gql(DELETE_NOTE, { id }, tokenA),
      async (qr) => {
        await qr.query(`DELETE FROM "client_note" WHERE "id" = $1`, [id]);
      },
    );
    expect(code(r)).toBe('NOT_FOUND');
  });

  it('the client list loads tasks and notes for all clients with one query each', async () => {
    const c2 = await createClient('b@example.com');
    const c3 = await createClient('c@example.com');
    await addTask('One', day(-3), tokenA, clientA);
    await addTask('Two', day(-2), tokenA, c2);
    await addTask('Three', day(-1), tokenA, c3);
    await gql(ADD_NOTE, { clientId: c2, body: 'n' }, tokenA);

    const ds = app.get(DataSource);
    const spy = jest.spyOn(ds, 'query');
    try {
      const r = await gql(`{ clients { id overdueTasks { id } tasks { id } notes { id } } }`, undefined, tokenA);
      expect(r.errors).toBeUndefined();
      expect(r.data.clients).toHaveLength(3);
      for (const c of r.data.clients) expect(c.overdueTasks).toHaveLength(1);
      const sqls = spy.mock.calls.map((c) => String(c[0]));
      expect(sqls.filter((s) => s.includes('"client_task"'))).toHaveLength(1);
      expect(sqls.filter((s) => s.includes('"client_note"'))).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
    expect((await gql(LIST_OVERDUE, undefined, tokenB)).data.clients).toEqual([]);
  });
});
