import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GqlExecutionContext, type GqlContextType } from '@nestjs/graphql';
import type { Request } from 'express';
import type { GqlContext } from '../graphql-context';
import { AuthService } from './auth.service';
import { IS_PUBLIC_KEY } from './public.decorator';
import './request-advisor';

const BEARER = /^Bearer ([^\s]+)$/;

/**
 * Global guard: resolves the advisor from `Authorization: Bearer <cookie value>` and puts it on the
 * GraphQL context. Every operation needs a valid session unless it is marked @Public().
 * Field resolvers are not guarded separately; their root operation already was.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()]);

    // GraphQL keeps the request inside its context; anything else (plain HTTP) uses the request itself.
    let target: Partial<GqlContext>;
    let req: Request | undefined;
    if (context.getType<GqlContextType>() === 'graphql') {
      const ctx = GqlExecutionContext.create(context).getContext<GqlContext>();
      target = ctx;
      req = ctx.req;
    } else {
      req = context.switchToHttp().getRequest<Request>();
      target = req as Partial<GqlContext>;
    }

    const header = req?.headers?.authorization;
    const token = typeof header === 'string' ? BEARER.exec(header)?.[1] : undefined;
    const session = token ? await this.auth.resolveSession(token) : null;
    if (session) {
      target.advisor = session.advisor;
      target.sessionId = session.id;
      // Also on the express request, so the rate limiter can track signed-in advisors individually.
      // Not for @Public() operations: sign-in/sign-up/demo stay per client IP even with a token,
      // otherwise each new sign-up's token would open a fresh rate-limit bucket.
      if (req && !isPublic) req.advisorId = session.advisor.id;
      return true;
    }
    if (isPublic) return true;
    throw new UnauthorizedException('Sign in to continue.');
  }
}
