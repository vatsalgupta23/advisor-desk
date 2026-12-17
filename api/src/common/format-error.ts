import { GraphQLFormattedError } from 'graphql';

const CODE_BY_STATUS: Record<number, string> = {
  400: 'BAD_USER_INPUT',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
};

/**
 * Turns Nest's HTTP exceptions into clean GraphQL errors the frontend can show:
 *   { message: "shares must be a positive number", extensions: { code: "BAD_USER_INPUT", details: [...] } }
 * and never sends stack traces or internal details to the browser.
 */
export function formatGraphQLError(formatted: GraphQLFormattedError): GraphQLFormattedError {
  const original = formatted.extensions?.originalError as
    | { message?: string | string[]; statusCode?: number }
    | undefined;

  if (original?.statusCode) {
    const details = Array.isArray(original.message) ? original.message : [original.message ?? formatted.message];
    return {
      message: details.join('; '),
      path: formatted.path,
      extensions: { code: CODE_BY_STATUS[original.statusCode] ?? 'ERROR', details },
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
