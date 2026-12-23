import { dailyJobToken } from './job-token';

// The web app's lib/job-token.test.ts checks the same value, so the two copies can't drift apart.
it('makes the token the web app sends', () => {
  expect(dailyJobToken('shared-test-value')).toBe('E_2PjthtYyvLZPuBRORg8Kf2OloXF6fzJ-BC1rZJBt0');
});
