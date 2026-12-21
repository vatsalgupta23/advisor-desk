import { Field, ID, InputType } from '@nestjs/graphql';
import { Transform } from 'class-transformer';
import { IsUUID, MaxLength, MinLength, Validate, ValidatorConstraint, type ValidatorConstraintInterface } from 'class-validator';
import { DUE_DATE_MESSAGE, isValidDueDate } from '../due-date';

export const MAX_TASK_TITLE = 200;

@ValidatorConstraint({ name: 'validDueDate' })
class ValidDueDate implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return isValidDueDate(value);
  }
  defaultMessage(): string {
    return DUE_DATE_MESSAGE;
  }
}

@InputType()
export class AddTaskInput {
  @Field(() => ID)
  @IsUUID()
  clientId: string;

  @Field()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(1, { message: `Title must be between 1 and ${MAX_TASK_TITLE} characters.` })
  @MaxLength(MAX_TASK_TITLE, { message: `Title must be between 1 and ${MAX_TASK_TITLE} characters.` })
  title: string;

  /** YYYY-MM-DD, a UTC calendar date. */
  @Field()
  @Validate(ValidDueDate)
  dueDate: string;
}
