import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

/** Accepts an integer within [min, max]; anything else is a 400 (BAD_USER_INPUT in GraphQL). */
@Injectable()
export class IntRangePipe implements PipeTransform<number, number> {
  constructor(
    private readonly name: string,
    private readonly min: number,
    private readonly max: number,
  ) {}

  transform(value: number): number {
    if (!Number.isInteger(value) || value < this.min || value > this.max) {
      throw new BadRequestException(`${this.name} must be a whole number between ${this.min} and ${this.max}`);
    }
    return value;
  }
}
