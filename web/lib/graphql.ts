import 'server-only';

/**
 * Tiny GraphQL client. Runs only on the server (Server Components and Server Actions),
 * so the browser never talks to the API directly and no API details reach the client.
 * A full app might use Apollo Client or urql; plain fetch keeps every step visible.
 */
const API_URL = process.env.API_URL ?? 'http://localhost:4000/graphql';

export class GraphQLRequestError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

export async function gql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables }),
      cache: 'no-store', // portfolio data must always be fresh
    });
  } catch {
    throw new GraphQLRequestError(`Can't reach the API at ${API_URL}. Is it running?`, 'API_UNREACHABLE');
  }

  const body = (await res.json()) as { data?: T; errors?: { message: string; extensions?: { code?: string } }[] };
  if (body.errors?.length) {
    const first = body.errors[0];
    throw new GraphQLRequestError(first.message, first.extensions?.code);
  }
  return body.data as T;
}
