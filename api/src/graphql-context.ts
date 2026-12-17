import type { Request, Response } from 'express';
import DataLoader from 'dataloader';
import { Holding } from './holdings/holding.entity';

/** What every resolver can read from `@Context()`. Built fresh for each request in app.module.ts. */
export interface GqlContext {
  req: Request;
  res: Response;
  loaders: {
    holdingsByClient: DataLoader<string, Holding[]>;
  };
}
