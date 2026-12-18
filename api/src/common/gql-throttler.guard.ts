import type { Request, Response } from 'express';
import { ExecutionContext, Injectable } from '@nestjs/common';
import { GqlExecutionContext, type GqlContextType } from '@nestjs/graphql';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * ThrottlerGuard only understands HTTP contexts. For GraphQL the request and response
 * live inside the GraphQL context, so pull them out from there; anything else uses the default.
 */
@Injectable()
export class GqlThrottlerGuard extends ThrottlerGuard {
  getRequestResponse(context: ExecutionContext) {
    if (context.getType<GqlContextType>() !== 'graphql') return super.getRequestResponse(context);
    const ctx = GqlExecutionContext.create(context).getContext<{ req: Request; res: Response }>();
    return { req: ctx.req, res: ctx.res };
  }
}
