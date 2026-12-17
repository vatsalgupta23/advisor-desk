import { BadRequestException, ParseUUIDPipe } from '@nestjs/common';
import { formatGraphQLError } from './format-error';
import { ParseIsoDatePipe } from './parse-iso-date.pipe';

// Mirrors what Nest does: the pipe throws, Apollo wraps it, formatGraphQLError shapes it.
async function codeFor(run: () => unknown): Promise<string | undefined> {
  try {
    await run();
  } catch (e) {
    const err = e as BadRequestException;
    const result = formatGraphQLError(
      { message: err.message, extensions: { code: 'INTERNAL_SERVER_ERROR', originalError: err.getResponse() } },
      { originalError: err },
    );
    return result.extensions?.code as string;
  }
  return undefined;
}

describe('id argument validation', () => {
  const pipe = new ParseUUIDPipe();
  const meta = { type: 'custom' as const };

  it('passes a valid uuid', async () => {
    const id = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
    await expect(pipe.transform(id, meta)).resolves.toBe(id);
  });

  it('maps a non-uuid to BAD_USER_INPUT', async () => {
    expect(await codeFor(() => pipe.transform('x', meta))).toBe('BAD_USER_INPUT');
  });
});

describe('asOf argument validation', () => {
  const pipe = new ParseIsoDatePipe();

  it('passes undefined/null through (defaults to today)', () => {
    expect(pipe.transform(undefined)).toBeUndefined();
    expect(pipe.transform(null)).toBeNull();
  });

  it('accepts a real calendar date', () => {
    expect(pipe.transform('2024-02-29')).toBe('2024-02-29');
  });

  it.each(['garbage', '2024-13-01', '2023-02-29', '2024-1-1', '2024-01-01T00:00:00Z', 'a'.repeat(10_000)])(
    'rejects %s with BAD_USER_INPUT',
    async (bad) => {
      expect(await codeFor(() => pipe.transform(bad))).toBe('BAD_USER_INPUT');
    },
  );
});
