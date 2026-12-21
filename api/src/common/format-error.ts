import { HttpException } from '@nestjs/common';
import { GraphQLFormattedError } from 'graphql';

const CODE_BY_STATUS: Record<number, string> = {
  400: 'BAD_USER_INPUT',
  401: 'UNAUTHENTICATED',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  429: 'TOO_MANY_REQUESTS',
};

/**
 * Turns Nest's HTTP exceptions into clean GraphQL errors the frontend can show:
 *   { message: "shares must be a positive number", extensions: { code: "BAD_USER_INPUT", details: [...] } }
 * and never sends stack traces or internal details to the browser.
 */
export function formatGraphQLError(formatted: GraphQLFormattedError, error?: unknown): GraphQLFormattedError {
  // Exceptions thrown inside a guard (e.g. the throttler) never get Nest's usual statusCode body,
  // so Apollo hands us the raw HttpException as the second argument; fall back to that.
  const thrown = (error as { originalError?: unknown } | undefined)?.originalError ?? error;
  const original = (formatted.extensions?.originalError ?? (thrown instanceof HttpException ? thrown : undefined)) as
    | { message?: string | string[]; statusCode?: number; status?: number; getStatus?: () => number }
    | undefined;

  // Nest's built-in exceptions carry `statusCode`; a bare HttpException (e.g. ThrottlerException) carries `status`.
  const statusCode = original?.statusCode ?? original?.status ?? original?.getStatus?.();
  if (original && statusCode) {
    const details = Array.isArray(original.message) ? original.message : [original.message ?? formatted.message];
    return {
      message: details.join('; '),
      path: formatted.path,
      extensions: { code: CODE_BY_STATUS[statusCode] ?? 'ERROR', details },
    };
  }

  // GraphQL's own errors (bad query syntax, unknown field) are already safe and useful.
  if (formatted.extensions?.code !== 'INTERNAL_SERVER_ERROR') {
    const extensions = { ...formatted.extensions };
    delete extensions.stacktrace;
    return { ...formatted, extensions };
  }

  // Anything unexpected: log it on the server, send a generic message.
  console.error('Unexpected GraphQL error:', formatted.message);
  return { message: 'Something went wrong. Please try again.', path: formatted.path, extensions: { code: 'INTERNAL_SERVER_ERROR' } };
}
