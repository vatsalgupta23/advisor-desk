import { createRequire } from 'node:module';
import { defineConfig, globalIgnores } from 'eslint/config';

// typescript-eslint cannot load TypeScript 7 yet (typescript-eslint#10940). Point its
// `require('typescript')` at the side-by-side TS 6 API; the build and `tsc` still use TS 7.
const require = createRequire(import.meta.url);
const Module = require('node:module');
const ts6 = require('@typescript/typescript6');
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'typescript' && /[\\/](@typescript-eslint|typescript-eslint|ts-api-utils)[\\/]/.test(parent?.filename ?? '')) {
    return ts6;
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { default: nextVitals } = await import('eslint-config-next/core-web-vitals');
const { default: nextTs } = await import('eslint-config-next/typescript');

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores(['.next/**', 'node_modules/**', 'next-env.d.ts']),
]);
