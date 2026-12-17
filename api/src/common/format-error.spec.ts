import { ThrottlerException } from '@nestjs/throttler';
import { formatGraphQLError } from './format-error';

describe('formatGraphQLError', () => {
  it('maps a 429 from the throttler to TOO_MANY_REQUESTS', () => {
    const result = formatGraphQLError({
      message: 'ThrottlerException: Too Many Requests',
      extensions: { originalError: { statusCode: 429, message: 'ThrottlerException: Too Many Requests' } },
    });
    expect(result.extensions?.code).toBe('TOO_MANY_REQUESTS');
  });

  it('maps a bare HttpException (status only, as ThrottlerException) to TOO_MANY_REQUESTS', () => {
    const result = formatGraphQLError({
      message: 'ThrottlerException: Too Many Requests',
      extensions: { originalError: { status: 429, message: 'ThrottlerException: Too Many Requests' } },
    });
    expect(result.extensions?.code).toBe('TOO_MANY_REQUESTS');
  });

  it('maps a ThrottlerException passed as the raw error (guard rejection) to TOO_MANY_REQUESTS', () => {
    const result = formatGraphQLError(
      { message: 'ThrottlerException: Too Many Requests', extensions: { code: 'INTERNAL_SERVER_ERROR' } },
      { originalError: new ThrottlerException() },
    );
    expect(result.extensions?.code).toBe('TOO_MANY_REQUESTS');
  });
});
