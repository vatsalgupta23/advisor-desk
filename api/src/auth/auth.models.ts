import { Field, ObjectType } from '@nestjs/graphql';
import { Advisor } from './advisor.entity';

@ObjectType()
export class AuthPayload {
  @Field({ description: 'Session cookie value; the web app stores it in an HttpOnly cookie.' })
  token: string;

  @Field(() => Advisor)
  advisor: Advisor;

  @Field()
  expiresAt: Date;
}

@ObjectType()
export class AuthConfig {
  @Field()
  demoEnabled: boolean;
}
