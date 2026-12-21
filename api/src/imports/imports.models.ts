import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class ImportRowModel {
  @Field(() => Int, {
    description: 'Row number as a spreadsheet shows it: the header is row 1',
  })
  line: number;

  @Field()
  ticker: string;

  @Field(() => Float, { nullable: true })
  shares: number | null;

  @Field(() => Float, { nullable: true })
  costBasisPerShare: number | null;

  @Field(() => String, {
    nullable: true,
    description: 'Why this row cannot be imported, in plain words',
  })
  error: string | null;

  @Field(() => String, {
    nullable: true,
    description: 'Extra information about a valid row, e.g. a repeated ticker',
  })
  note: string | null;
}

@ObjectType()
export class ImportPreview {
  @Field(() => String, {
    nullable: true,
    description: 'Set when the file as a whole cannot be used; rows is then empty',
  })
  fileError: string | null;

  @Field(() => [ImportRowModel])
  rows: ImportRowModel[];

  @Field(() => Int)
  validCount: number;

  @Field(() => Int)
  errorCount: number;
}

@ObjectType()
export class ImportResult {
  @Field(() => Int)
  imported: number;
}
