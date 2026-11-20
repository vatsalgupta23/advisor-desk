import { Field, InputType } from '@nestjs/graphql';
import { IsEmail, IsEnum, MinLength } from 'class-validator';
import { ClientType } from '../client.entity';

@InputType()
export class CreateClientInput {
  @Field()
  @MinLength(2)
  name: string;

  @Field()
  @IsEmail()
  email: string;

  @Field(() => ClientType, { defaultValue: ClientType.INDIVIDUAL })
  @IsEnum(ClientType)
  type: ClientType;
}
