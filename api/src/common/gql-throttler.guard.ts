import type { Request, Response } from 'express';
import { ExecutionContext, Injectable } from '@nestjs/common';
import { GqlExecutionContext, type GqlContextType } from '@nestjs/graphql';
import { ThrottlerGuard } from '@nestjs/throttler';
import '../auth/request-advisor';

/**
 * ThrottlerGuard only understands HTTP contexts. For GraphQL the request and response
 * live inside the GraphQL context, so pull them out from there; anything else uses the default.
 *
 * Signed-in requests are limited per advisor (AuthGuard runs first and sets req.advisorId), so
 * advisors behind one shared IP do not use up each other's limits. Public operations (sign-in,
 * sign-up, demo sign-in) stay per client IP.
 */
@Injectable()
export class GqlThrottlerGuard extends ThrottlerGuard {
  getRequestResponse(context: ExecutionContext) {
    if (context.getType<GqlContextType>() !== 'graphql') return super.getRequestResponse(context);
    const ctx = GqlExecutionContext.create(context).getContext<{ req: Request; res: Response }>();
    return { req: ctx.req, res: ctx.res };
  }

  protected getTracker(req: Request): Promise<string> {
    const { advisorId, ip } = req;
    return Promise.resolve(advisorId ? `advisor:${advisorId}` : `ip:${ip}`);
  }
}
