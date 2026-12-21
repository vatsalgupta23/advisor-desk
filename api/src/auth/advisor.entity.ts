import { Field, ID, ObjectType } from '@nestjs/graphql';
import { BeforeInsert, BeforeUpdate, Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** GraphQL exposes id, email and name only; passwordHash never leaves the API. */
@ObjectType()
@Entity()
export class Advisor {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field()
  @Column({ unique: true })
  email: string;

  @Field()
  @Column()
  name: string;

  /** NULL means the account cannot sign in with a password (demo and legacy advisors). */
  @Column({ type: 'varchar', nullable: true })
  passwordHash: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @BeforeInsert()
  @BeforeUpdate()
  normaliseEmail(): void {
    if (typeof this.email === 'string') this.email = this.email.trim().toLowerCase();
  }
}
