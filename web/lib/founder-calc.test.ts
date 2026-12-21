import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
const lf = (s: string) => s.replace(/\r\n/g, '\n');

describe('founder calc copy', () => {
  it('is identical to the API file', () => {
    const api = lf(readFileSync(path.resolve(here, '../../api/src/founders/founder.calc.ts'), 'utf8'));
    const web = lf(readFileSync(path.resolve(here, 'founder-calc.ts'), 'utf8'));
    expect(web, 'web/lib/founder-calc.ts has drifted: copy api/src/founders/founder.calc.ts over it').toBe(api);
  });
});
