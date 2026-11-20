import DataLoader from 'dataloader';
import { Holding } from './holdings/holding.entity';

/** What every resolver can read from `@Context()`. Built fresh for each request in app.module.ts. */
export interface GqlContext {
  loaders: {
    holdingsByClient: DataLoader<string, Holding[]>;
  };
}
