import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

/** Accepts only real calendar dates written YYYY-MM-DD; leaves undefined/null alone so optional args still work. */
@Injectable()
export class ParseIsoDatePipe implements PipeTransform<string | null | undefined, string | null | undefined> {
  transform(value: string | null | undefined): string | null | undefined {
    if (value === undefined || value === null) return value;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (match) {
      const [, y, m, d] = match.map(Number);
      const date = new Date(Date.UTC(y, m - 1, d));
      if (date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d) return value;
    }
    throw new BadRequestException('asOf must be a valid date in YYYY-MM-DD format');
  }
}
