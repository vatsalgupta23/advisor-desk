import 'reflect-metadata';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { buildSchema, parse, validate as gqlValidate } from 'graphql';
import depthLimit from 'graphql-depth-limit';
import { CreateClientInput } from '../clients/dto/create-client.input';
import { AddHoldingInput } from '../holdings/dto/add-holding.input';
import { UpsertFounderProfileInput } from '../founders/founder.models';

const UUID = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';

const validFounder = {
  clientId: UUID,
  companyName: 'Acme',
  totalShares: 1_000_000,
  fairValuePerShare: 1.5,
  vestingStartDate: '2024-01-01',
  cliffMonths: 12,
  vestingMonths: 48,
  filed83b: false,
  companyCash: 1000,
  monthlyBurn: 100,
};

async function errorFields<T extends object>(cls: new () => T, plain: object): Promise<string[]> {
  const errors = await validate(plainToInstance(cls, plain));
  return errors.map((e) => e.property);
}

describe('input length and range limits', () => {
  it('accepts valid inputs', async () => {
    expect(await errorFields(CreateClientInput, { name: 'Jane', email: 'jane@example.com', type: 'INDIVIDUAL' })).toEqual([]);
    expect(await errorFields(UpsertFounderProfileInput, validFounder)).toEqual([]);
  });

  it('rejects a 201-char client name', async () => {
    expect(await errorFields(CreateClientInput, { name: 'a'.repeat(201), email: 'jane@example.com', type: 'INDIVIDUAL' })).toContain('name');
  });

  it('rejects a 255-char email', async () => {
    const email = 'a'.repeat(255 - '@example.com'.length) + '@example.com';
    expect(email).toHaveLength(255);
    expect(await errorFields(CreateClientInput, { name: 'Jane', email, type: 'INDIVIDUAL' })).toContain('email');
  });

  it('rejects an over-long company name', async () => {
    expect(await errorFields(UpsertFounderProfileInput, { ...validFounder, companyName: 'a'.repeat(201) })).toContain('companyName');
  });

  it('rejects totalShares above 2 billion', async () => {
    expect(await errorFields(UpsertFounderProfileInput, { ...validFounder, totalShares: 2_000_000_001 })).toContain('totalShares');
  });

  it('rejects negative monthlyBurn', async () => {
    expect(await errorFields(UpsertFounderProfileInput, { ...validFounder, monthlyBurn: -1 })).toContain('monthlyBurn');
  });

  it('rejects month counts above 600', async () => {
    expect(await errorFields(UpsertFounderProfileInput, { ...validFounder, vestingMonths: 601 })).toContain('vestingMonths');
    expect(await errorFields(UpsertFounderProfileInput, { ...validFounder, cliffMonths: 601 })).toContain('cliffMonths');
  });

  it('rejects absurd holding shares', async () => {
    expect(await errorFields(AddHoldingInput, { clientId: UUID, ticker: 'AAPL', shares: 1e13, costBasisPerShare: 10 })).toContain('shares');
  });
});

describe('GraphQL depth limit', () => {
  const schema = buildSchema('type N { n: N, v: Int } type Query { n: N }');
  const DEPTH = 8; // nest(n) puts the leaf field at depth n (root field = depth 0)
  const nest = (levels: number) => `{ ${'n { '.repeat(levels)}v ${'} '.repeat(levels)}}`;

  it('allows the maximum depth of 8', () => {
    expect(gqlValidate(schema, parse(nest(DEPTH)), [depthLimit(8)])).toHaveLength(0);
  });

  it('rejects one level deeper (depth 9) with one error', () => {
    expect(gqlValidate(schema, parse(nest(DEPTH + 1)), [depthLimit(8)])).toHaveLength(1);
  });
});
