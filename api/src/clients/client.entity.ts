import { Field, ID, ObjectType, registerEnumType } from '@nestjs/graphql';
import { Column, CreateDateColumn, Entity, OneToMany, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Holding } from '../holdings/holding.entity';
import { FounderProfile } from '../founders/founder-profile.entity';

export enum ClientType {
  INDIVIDUAL = 'INDIVIDUAL',
  FOUNDER = 'FOUNDER',
}
registerEnumType(ClientType, { name: 'ClientType' });

/**
 * One class does two jobs:
 *  - @Entity / @Column  -> TypeORM maps it to the `client` table
 *  - @ObjectType / @Field -> NestJS turns it into the GraphQL `Client` type
 * Relations are NOT exposed with @Field here; resolvers load them on demand.
 */
@ObjectType()
@Entity()
export class Client {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field()
  @Column()
  name: string;

  @Field()
  @Column({ unique: true })
  email: string;

  @Field(() => ClientType)
  @Column({ type: 'enum', enum: ClientType, default: ClientType.INDIVIDUAL })
  type: ClientType;

  @Field()
  @CreateDateColumn()
  createdAt: Date;

  @OneToMany(() => Holding, (h) => h.client)
  holdings: Holding[];

  @OneToOne(() => FounderProfile, (f) => f.client)
  founderProfile?: FounderProfile;
}
