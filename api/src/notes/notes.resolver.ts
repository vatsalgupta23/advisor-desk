import { ParseUUIDPipe } from '@nestjs/common';
import { Args, ID, Mutation, Resolver } from '@nestjs/graphql';
import { Throttle } from '@nestjs/throttler';
import type { Advisor } from '../auth/advisor.entity';
import { CurrentAdvisor } from '../auth/current-advisor.decorator';
import { ClientNote } from './client-note.entity';
import { ClientTask } from './client-task.entity';
import { AddTaskInput } from './dto/add-task.input';
import { NotesService } from './notes.service';
import { TrimmedTextPipe } from './text.pipe';

export const MAX_NOTE_BODY = 2000;

@Resolver()
export class NotesResolver {
  constructor(private readonly notes: NotesService) {}

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Mutation(() => ClientNote)
  addNote(
    @CurrentAdvisor() advisor: Advisor,
    @Args('clientId', { type: () => ID }, new ParseUUIDPipe()) clientId: string,
    @Args('body', new TrimmedTextPipe('Note', 1, MAX_NOTE_BODY)) body: string,
  ): Promise<ClientNote> {
    return this.notes.addNote(advisor.id, clientId, body);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Mutation(() => Boolean)
  deleteNote(
    @CurrentAdvisor() advisor: Advisor,
    @Args('id', { type: () => ID }, new ParseUUIDPipe()) id: string,
  ): Promise<boolean> {
    return this.notes.deleteNote(advisor.id, id);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Mutation(() => ClientTask)
  addTask(@CurrentAdvisor() advisor: Advisor, @Args('input') input: AddTaskInput): Promise<ClientTask> {
    return this.notes.addTask(advisor.id, input);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Mutation(() => ClientTask)
  setTaskDone(
    @CurrentAdvisor() advisor: Advisor,
    @Args('id', { type: () => ID }, new ParseUUIDPipe()) id: string,
    @Args('done') done: boolean,
  ): Promise<ClientTask> {
    return this.notes.setTaskDone(advisor.id, id, done);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Mutation(() => Boolean)
  deleteTask(
    @CurrentAdvisor() advisor: Advisor,
    @Args('id', { type: () => ID }, new ParseUUIDPipe()) id: string,
  ): Promise<boolean> {
    return this.notes.deleteTask(advisor.id, id);
  }
}
