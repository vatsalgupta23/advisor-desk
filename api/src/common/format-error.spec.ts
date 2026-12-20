import { UnauthorizedException } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { formatGraphQLError } from './format-error';
import { THROTTLE_ERROR_MESSAGE } from './throttle.config';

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

  it('does not expose the exception class name to clients', () => {
    const exception = new ThrottlerException(THROTTLE_ERROR_MESSAGE);
    const result = formatGraphQLError(
      { message: `ThrottlerException: ${exception.message}`, extensions: { code: 'INTERNAL_SERVER_ERROR' } },
      { originalError: exception },
    );
    expect(result.extensions?.code).toBe('TOO_MANY_REQUESTS');
    expect(result.message).toBe(THROTTLE_ERROR_MESSAGE);
    expect(result.message).not.toContain('ThrottlerException');
  });

  it('maps a 401 thrown by a resolver to UNAUTHENTICATED with its message', () => {
    const result = formatGraphQLError({
      message: 'Email or password is incorrect.',
      extensions: { originalError: { statusCode: 401, message: 'Email or password is incorrect.' } },
    });
    expect(result.extensions?.code).toBe('UNAUTHENTICATED');
    expect(result.message).toBe('Email or password is incorrect.');
  });

  it('maps an UnauthorizedException thrown by a guard (raw error) to UNAUTHENTICATED', () => {
    const result = formatGraphQLError(
      { message: 'Sign in to continue.', extensions: { code: 'INTERNAL_SERVER_ERROR' } },
      { originalError: new UnauthorizedException('Sign in to continue.') },
    );
    expect(result.extensions?.code).toBe('UNAUTHENTICATED');
    expect(result.message).toBe('Sign in to continue.');
  });
});
