import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

/** Trims a string argument, then requires `min`..`max` characters. Blank input is a 400 (BAD_USER_INPUT). */
@Injectable()
export class TrimmedTextPipe implements PipeTransform<unknown, string> {
  constructor(
    private readonly name: string,
    private readonly min: number,
    private readonly max: number,
  ) {}

  transform(value: unknown): string {
    const text = typeof value === 'string' ? value.trim() : '';
    if (text.length < this.min || text.length > this.max) {
      throw new BadRequestException(`${this.name} must be between ${this.min} and ${this.max} characters.`);
    }
    return text;
  }
}
