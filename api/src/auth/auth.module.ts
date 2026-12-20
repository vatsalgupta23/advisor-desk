import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Advisor } from './advisor.entity';
import { Session } from './session.entity';
import { SignInAttempt } from './sign-in-attempt.entity';
import { SignInLimiter } from './sign-in-limiter';
import { AuthService } from './auth.service';
import { AuthResolver } from './auth.resolver';
import { AuthGuard } from './auth.guard';

@Module({
  imports: [TypeOrmModule.forFeature([Advisor, Session, SignInAttempt])],
  providers: [AuthService, AuthResolver, AuthGuard, SignInLimiter],
  exports: [AuthService, AuthGuard],
})
export class AuthModule {}
