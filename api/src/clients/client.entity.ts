import { Field, ID, ObjectType, registerEnumType } from '@nestjs/graphql';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Advisor } from '../auth/advisor.entity';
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
@Index(['advisorId', 'email'], { unique: true })
export class Client {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field()
  @Column()
  name: string;

  @Field()
  @Column()
  email: string;

  /** Owner. Not exposed over GraphQL. */
  @Column('uuid')
  advisorId: string;

  @ManyToOne(() => Advisor, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'advisorId' })
  advisor?: Advisor;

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
