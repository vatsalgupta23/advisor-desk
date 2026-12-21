import { Field, GraphQLISODateTime, ID, ObjectType } from '@nestjs/graphql';
import { Column, CreateDateColumn, Entity, Index, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Client } from '../clients/client.entity';

/** A follow-up with a due date. Open while `doneAt` is null. Due dates are calendar dates in UTC. */
@ObjectType()
@Entity()
@Index(['clientId', 'doneAt', 'dueDate'])
export class ClientTask {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  clientId: string;

  @ManyToOne(() => Client, { onDelete: 'CASCADE', nullable: false })
  client?: Client;

  @Field()
  @Column({ length: 200 })
  title: string;

  /** YYYY-MM-DD (UTC calendar date); the pg driver returns `date` columns as strings. */
  @Field()
  @Column('date')
  dueDate: string;

  @Field(() => GraphQLISODateTime, { nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  doneAt: Date | null;

  @Field(() => GraphQLISODateTime)
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
