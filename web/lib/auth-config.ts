import 'server-only';
import { gql } from './graphql';
import { AUTH_CONFIG } from './queries';

/** Whether to offer the demo. Any failure (API down) means no demo button, never a broken page. */
export async function demoEnabled(): Promise<boolean> {
  try {
    const { authConfig } = await gql<{ authConfig: { demoEnabled: boolean } }>(AUTH_CONFIG, undefined, { auth: false });
    return authConfig.demoEnabled === true;
  } catch {
    return false;
  }
}
