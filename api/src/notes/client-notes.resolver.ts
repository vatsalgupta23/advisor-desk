import { Args, Context, Int, Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Client } from '../clients/client.entity';
import type { GqlContext } from '../graphql-context';
import { IntRangePipe } from '../common/int-range.pipe';
import { todayUtc } from '../snapshots/snapshots.service';
import { ClientNote } from './client-note.entity';
import { ClientTask } from './client-task.entity';
import { MAX_LIST_ROWS } from './notes.service';

/** Adds `notes`, `tasks` and `overdueTasks` to `Client` from inside the notes module. */
@Resolver(() => Client)
export class ClientNotesResolver {
  @ResolveField('notes', () => [ClientNote])
  async notes(
    @Parent() client: Client,
    @Context() ctx: GqlContext,
    @Args('limit', { type: () => Int, defaultValue: 50 }, new IntRangePipe('limit', 1, MAX_LIST_ROWS)) limit: number,
  ): Promise<ClientNote[]> {
    return (await ctx.loaders.notesByClient.load(client.id)).slice(0, limit);
  }

  @ResolveField('tasks', () => [ClientTask])
  tasks(@Parent() client: Client, @Context() ctx: GqlContext): Promise<ClientTask[]> {
    return ctx.loaders.tasksByClient.load(client.id);
  }

  /** Open tasks due before today (UTC). A task due today is not overdue. */
  @ResolveField('overdueTasks', () => [ClientTask])
  async overdueTasks(@Parent() client: Client, @Context() ctx: GqlContext): Promise<ClientTask[]> {
    const today = todayUtc();
    return (await ctx.loaders.tasksByClient.load(client.id)).filter((t) => t.doneAt === null && t.dueDate < today);
  }
}
