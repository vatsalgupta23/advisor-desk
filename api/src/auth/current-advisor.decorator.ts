import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { GqlContext } from '../graphql-context';
import type { Advisor } from './advisor.entity';

/** The signed-in advisor, set on the GraphQL context by AuthGuard. */
export const CurrentAdvisor = createParamDecorator((_data: unknown, context: ExecutionContext): Advisor => {
  const advisor = GqlExecutionContext.create(context).getContext<GqlContext>().advisor;
  // Only reachable if a @Public() operation asks for the advisor; fail closed.
  if (!advisor) throw new UnauthorizedException('Sign in to continue.');
  return advisor;
});
