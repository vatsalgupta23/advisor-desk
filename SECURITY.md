# Security Policy

## Supported versions

Only the `main` branch is supported. Fixes land there; there are no maintained release branches.

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting: on the repository, go to **Security → Report a vulnerability**. Include what you found, how to reproduce it, and the impact you expect.

## Scope

In scope: the GraphQL API (`api/`), the Next.js web app (`web/`), their configuration, and the CI workflows in `.github/`.

Out of scope: findings that need a compromised machine or stolen credentials, denial of service through sheer traffic volume, and issues in third-party services (Financial Modeling Prep, GitHub, hosting providers) that belong to those vendors.

## Response time

This is a personal project maintained on a best-effort basis. I'll acknowledge reports and work on fixes as quickly as I can. You will be credited in the fix unless you prefer not to be.

## Dependency overrides and known advisories

The API's `package.json` uses npm `overrides` to force patched versions of two packages that `@nestjs/graphql` 13 pins exactly:

- `ws` 8.23.0
- `@graphql-tools/utils` 12.1.0

`npm audit --audit-level=high` runs in CI for both packages.

### Known accepted advisories

Three moderate advisories remain in `typeorm`'s `glob` / `minimatch` dependencies. They are only fixed by TypeORM 1.x, which is a breaking upgrade. They sit in CLI/glob paths used to find migration and entity files from our own configuration, not in code that handles user input. Revisit when moving to TypeORM 1.x.
