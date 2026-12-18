import { Field, InputType } from '@nestjs/graphql';
import { IsEmail, IsEnum, MaxLength, MinLength } from 'class-validator';
import { ClientType } from '../client.entity';

@InputType()
export class CreateClientInput {
  @Field()
  @MinLength(2)
  @MaxLength(200)
  name: string;

  @Field()
  @IsEmail()
  @MaxLength(254)
  email: string;

  @Field(() => ClientType, { defaultValue: ClientType.INDIVIDUAL })
  @IsEnum(ClientType)
  type: ClientType;
}
