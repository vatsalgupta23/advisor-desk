import { UnauthorizedException } from '@nestjs/common';
import { Args, Context, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Throttle } from '@nestjs/throttler';
import type { GqlContext } from '../graphql-context';
import { Advisor } from './advisor.entity';
import { AuthConfig, AuthPayload } from './auth.models';
import { AuthService } from './auth.service';
import { CurrentAdvisor } from './current-advisor.decorator';
import { SignInInput } from './dto/sign-in.input';
import { SignUpInput } from './dto/sign-up.input';
import { Public } from './public.decorator';

const MINUTE = 60_000;

@Resolver()
export class AuthResolver {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 3, ttl: MINUTE } })
  @Mutation(() => AuthPayload)
  signUp(@Args('input') input: SignUpInput): Promise<AuthPayload> {
    return this.auth.signUp(input);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: MINUTE } })
  @Mutation(() => AuthPayload)
  signIn(@Args('input') input: SignInInput): Promise<AuthPayload> {
    return this.auth.signIn(input);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: MINUTE } })
  @Mutation(() => AuthPayload)
  demoSignIn(): Promise<AuthPayload> {
    return this.auth.demoSignIn();
  }

  @Throttle({ default: { limit: 60, ttl: MINUTE } })
  @Mutation(() => Boolean, { description: 'Ends the current session only.' })
  signOut(@CurrentAdvisor() advisor: Advisor, @Context() ctx: GqlContext): Promise<boolean> {
    if (!ctx.sessionId) throw new UnauthorizedException('Sign in to continue.');
    return this.auth.signOut(ctx.sessionId, advisor.id);
  }

  @Query(() => Advisor)
  me(@CurrentAdvisor() advisor: Advisor): Advisor {
    return advisor;
  }

  @Public()
  @Query(() => AuthConfig)
  authConfig(): AuthConfig {
    return { demoEnabled: this.auth.demoEnabled };
  }
}
