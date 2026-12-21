import type { Request, Response } from 'express';
import DataLoader from 'dataloader';
import { Holding } from './holdings/holding.entity';
import type { TargetAllocation } from './targets/target-allocation.entity';
import type { ClientNote } from './notes/client-note.entity';
import type { ClientTask } from './notes/client-task.entity';
import type { Advisor } from './auth/advisor.entity';

/** What every resolver can read from `@Context()`. Built fresh for each request in app.module.ts. */
export interface GqlContext {
  req: Request;
  res: Response;
  loaders: {
    holdingsByClient: DataLoader<string, Holding[]>;
    targetsByClient: DataLoader<string, TargetAllocation[]>;
    notesByClient: DataLoader<string, ClientNote[]>;
    tasksByClient: DataLoader<string, ClientTask[]>;
  };
  /** Set by AuthGuard when the request carries a valid session (always, outside @Public() operations). */
  advisor?: Advisor;
  /** Id of the session row behind `advisor`; signOut deletes exactly this row. */
  sessionId?: string;
}
