import { expect, it } from 'vitest';
import { dailyJobToken } from './job-token';

// The API's job-token.spec.ts checks the same value, so the two copies can't drift apart.
it('makes the token the API expects', () => {
  expect(dailyJobToken('shared-test-value')).toBe('E_2PjthtYyvLZPuBRORg8Kf2OloXF6fzJ-BC1rZJBt0');
});
