import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import DataLoader from 'dataloader';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { lockOwnedClient } from '../clients/clients.service';
import { ClientNote } from './client-note.entity';
import { ClientTask } from './client-task.entity';
import { AddTaskInput } from './dto/add-task.input';

/** Most rows a client's notes or tasks list returns. */
export const MAX_LIST_ROWS = 200;

@Injectable()
export class NotesService {
  constructor(
    @InjectRepository(ClientNote) private readonly notes: Repository<ClientNote>,
    @InjectRepository(ClientTask) private readonly tasks: Repository<ClientTask>,
    private readonly dataSource: DataSource,
  ) {}

  /** One loader per request: every client's newest notes (up to 200 each) in a single query. */
  createNotesLoader(): DataLoader<string, ClientNote[]> {
    return new DataLoader(async (clientIds: readonly string[]) => {
      const rows: ClientNote[] = await this.dataSource.query(
        `SELECT "id", "clientId", "body", "createdAt" FROM (
           SELECT n.*, ROW_NUMBER() OVER (PARTITION BY n."clientId" ORDER BY n."createdAt" DESC, n."id") AS rn
           FROM "client_note" n WHERE n."clientId" = ANY($1::uuid[])
         ) t WHERE rn <= $2 ORDER BY "createdAt" DESC, "id"`,
        [[...clientIds], MAX_LIST_ROWS],
      );
      return clientIds.map((id) => rows.filter((r) => r.clientId === id));
    });
  }

  /**
   * One loader per request: every client's tasks (up to 200 each) in a single query. Open tasks come
   * first by due date, then done tasks, latest first. Callers filter this list for overdue ones.
   */
  createTasksLoader(): DataLoader<string, ClientTask[]> {
    return new DataLoader(async (clientIds: readonly string[]) => {
      const rows: ClientTask[] = await this.dataSource.query(
        `SELECT "id", "clientId", "title", "dueDate"::text AS "dueDate", "doneAt", "createdAt" FROM (
           SELECT t.*, ROW_NUMBER() OVER (
             PARTITION BY t."clientId"
             ORDER BY (t."doneAt" IS NOT NULL), CASE WHEN t."doneAt" IS NULL THEN t."dueDate" END ASC, t."doneAt" DESC, t."createdAt", t."id"
           ) AS rn
           FROM "client_task" t WHERE t."clientId" = ANY($1::uuid[])
         ) x WHERE rn <= $2
         ORDER BY ("doneAt" IS NOT NULL), CASE WHEN "doneAt" IS NULL THEN "dueDate" END ASC, "doneAt" DESC, "createdAt", "id"`,
        [[...clientIds], MAX_LIST_ROWS],
      );
      return clientIds.map((id) => rows.filter((r) => r.clientId === id));
    });
  }

  async addNote(advisorId: string, clientId: string, body: string): Promise<ClientNote> {
    return this.dataSource.transaction(async (manager) => {
      await lockOwnedClient(manager, advisorId, clientId);
      const repo = manager.getRepository(ClientNote);
      return repo.save(repo.create({ clientId, body }));
    });
  }

  async deleteNote(advisorId: string, id: string): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      await this.lockedRow(manager, ClientNote, 'note', advisorId, id);
      await manager.getRepository(ClientNote).delete({ id });
      return true;
    });
  }

  async addTask(advisorId: string, input: AddTaskInput): Promise<ClientTask> {
    return this.dataSource.transaction(async (manager) => {
      await lockOwnedClient(manager, advisorId, input.clientId);
      const repo = manager.getRepository(ClientTask);
      return repo.save(repo.create({ clientId: input.clientId, title: input.title, dueDate: input.dueDate, doneAt: null }));
    });
  }

  async setTaskDone(advisorId: string, id: string, done: boolean): Promise<ClientTask> {
    return this.dataSource.transaction(async (manager) => {
      const task = await this.lockedRow(manager, ClientTask, 'task', advisorId, id);
      const repo = manager.getRepository(ClientTask);
      task.doneAt = done ? (task.doneAt ?? new Date()) : null;
      return repo.save(task);
    });
  }

  async deleteTask(advisorId: string, id: string): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      await this.lockedRow(manager, ClientTask, 'task', advisorId, id);
      await manager.getRepository(ClientTask).delete({ id });
      return true;
    });
  }

  /**
   * The note/task with this id, read while holding its client's lock. The first read only finds the
   * client; the row is read again after the lock is taken, so a delete that ran while this call waited
   * is seen as NotFound instead of being saved back.
   */
  private async lockedRow<T extends ClientNote | ClientTask>(
    manager: EntityManager,
    entity: new () => T,
    label: string,
    advisorId: string,
    id: string,
  ): Promise<T> {
    const first = await this.ownedRow(manager, entity, label, advisorId, id);
    await lockOwnedClient(manager, advisorId, first.clientId);
    return this.ownedRow(manager, entity, label, advisorId, id);
  }

  /** The note/task with this id, only if its client belongs to the advisor; otherwise NotFound. */
  private async ownedRow<T extends ClientNote | ClientTask>(
    manager: EntityManager,
    entity: new () => T,
    label: string,
    advisorId: string,
    id: string,
  ): Promise<T> {
    const row = await manager
      .getRepository(entity)
      .createQueryBuilder('r')
      .innerJoin('r.client', 'c')
      .where('r.id = :id AND c."advisorId" = :advisorId', { id, advisorId })
      .getOne();
    if (!row) throw new NotFoundException(`${label[0].toUpperCase()}${label.slice(1)} ${id} not found`);
    return row as T;
  }
}
