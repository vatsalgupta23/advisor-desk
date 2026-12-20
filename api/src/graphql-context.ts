import type { Request, Response } from 'express';
import DataLoader from 'dataloader';
import { Holding } from './holdings/holding.entity';
import type { Advisor } from './auth/advisor.entity';

/** What every resolver can read from `@Context()`. Built fresh for each request in app.module.ts. */
export interface GqlContext {
  req: Request;
  res: Response;
  loaders: {
    holdingsByClient: DataLoader<string, Holding[]>;
  };
  /** Set by AuthGuard when the request carries a valid session (always, outside @Public() operations). */
  advisor?: Advisor;
  /** Id of the session row behind `advisor`; signOut deletes exactly this row. */
  sessionId?: string;
}
