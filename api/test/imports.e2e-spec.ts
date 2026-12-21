import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createTestApp, resetDatabase, type Gql, type GqlResult } from './setup';

const PASSWORD = 'correct horse battery staple';
const code = (r: GqlResult): string | undefined => r.errors?.[0]?.extensions?.code;

const SIGN_UP = `mutation($input: SignUpInput!) { signUp(input: $input) { token } }`;
const CREATE_CLIENT = `mutation($input: CreateClientInput!) { createClient(input: $input) { id } }`;
const ADD_HOLDING = `mutation($input: AddHoldingInput!) { addHolding(input: $input) { id } }`;
const PREVIEW = `mutation($clientId: ID!, $csv: String!) { previewHoldingsImport(clientId: $clientId, csv: $csv) {
  fileError validCount errorCount rows { line ticker shares costBasisPerShare error note } } }`;
const IMPORT = `mutation($clientId: ID!, $csv: String!) { importHoldings(clientId: $clientId, csv: $csv) { imported } }`;

describe('CSV holdings import (e2e)', () => {
  let app: INestApplication;
  let gql: Gql;
  let ds: DataSource;
  let ipSeq = 0;
  let tokenA: string;
  let tokenB: string;
  let clientA: string;

  const signUp = async (email: string): Promise<string> => {
    ipSeq += 1;
    const r = await gql(SIGN_UP, { input: { email, name: 'Test Advisor', password: PASSWORD } }, undefined, {
      'X-Forwarded-For': `10.9.0.${ipSeq}`,
    });
    return r.data.signUp.token;
  };
  const holdings = (clientId = clientA) =>
    ds
      .query<{ ticker: string; shares: string; costBasisPerShare: string }[]>(
        'SELECT "ticker", "shares", "costBasisPerShare" FROM "holding" WHERE "clientId" = $1 ORDER BY "ticker"',
        [clientId],
      )
      .then((rows) =>
        rows.map((h) => ({
          ticker: h.ticker,
          shares: Number(h.shares),
          costBasisPerShare: Number(h.costBasisPerShare),
        })),
      );

  beforeAll(async () => {
    ({ app, gql } = await createTestApp({
      TRUST_PROXY: 'true',
      DEMO_MODE: 'false',
      FMP_API_KEY: '',
    }));
    ds = app.get(DataSource);
  });
  afterAll(async () => app?.close());
  beforeEach(async () => {
    await resetDatabase();
    tokenA = await signUp('a@example.com');
    tokenB = await signUp('b@example.com');
    clientA = (await gql(CREATE_CLIENT, { input: { name: 'Ay Client', email: 'ay@example.com' } }, tokenA)).data
      .createClient.id;
    await gql(
      ADD_HOLDING,
      {
        input: {
          clientId: clientA,
          ticker: 'AAPL',
          shares: 10,
          costBasisPerShare: 100,
        },
      },
      tokenA,
    );
  });

  it('previews mixed rows with per-row errors and writes nothing', async () => {
    const csv = '\uFEFFTicker,Shares,Cost_Per_Share\r\nMSFT,5,300\r\nBAD1,1,1\r\nVTI,x,2\r\n';
    const r = await gql(PREVIEW, { clientId: clientA, csv }, tokenA);
    expect(r.errors).toBeUndefined();
    const p = r.data.previewHoldingsImport;
    expect(p).toMatchObject({ fileError: null, validCount: 1, errorCount: 2 });
    expect(p.rows.map((x: { line: number; error: string | null }) => [x.line, x.error === null])).toEqual([
      [2, true],
      [3, false],
      [4, false],
    ]);
    expect(p.rows[1].error).toMatch(/Ticker "BAD1"/);
    expect(await holdings()).toHaveLength(1);
  });

  it('preview reports a file-level problem without failing', async () => {
    const r = await gql(PREVIEW, { clientId: clientA, csv: 'ticker,shares\nAAPL,1' }, tokenA);
    expect(r.errors).toBeUndefined();
    expect(r.data.previewHoldingsImport.fileError).toMatch(/cost_per_share/);
  });

  it('imports a valid file: merges into held tickers at weighted cost and combines repeated tickers', async () => {
    const csv = 'ticker,shares,cost_per_share\nAAPL,10,200\nVTI,2,100\nvti,2,200\n';
    const r = await gql(IMPORT, { clientId: clientA, csv }, tokenA);
    expect(r.errors).toBeUndefined();
    expect(r.data.importHoldings.imported).toBe(3);
    const rows = await holdings();
    expect(rows.map((h) => h.ticker)).toEqual(['AAPL', 'VTI']);
    expect(rows[0]).toMatchObject({ shares: 20, costBasisPerShare: 150 }); // (10*100 + 10*200) / 20
    expect(rows[1]).toMatchObject({ shares: 4, costBasisPerShare: 150 }); // (2*100 + 2*200) / 4
  });

  it('imports nothing when one row is bad, and the error names the row', async () => {
    const csv = 'ticker,shares,cost_per_share\nMSFT,5,300\nVTI,0,10\n';
    const r = await gql(IMPORT, { clientId: clientA, csv }, tokenA);
    expect(code(r)).toBe('BAD_USER_INPUT');
    expect(r.errors?.[0]?.message).toMatch(/Nothing was imported\. Row 3: Shares must be more than 0/);
    expect((await holdings()).map((h) => h.ticker)).toEqual(['AAPL']);
  });

  it('never trusts an earlier preview: a file that was valid once is re-checked on import', async () => {
    const good = 'ticker,shares,cost_per_share\nMSFT,5,300\n';
    expect((await gql(PREVIEW, { clientId: clientA, csv: good }, tokenA)).data.previewHoldingsImport.errorCount).toBe(
      0,
    );
    const tampered = 'ticker,shares,cost_per_share\nMSFT,5,300\nNOPE!,1,1\n';
    expect(code(await gql(IMPORT, { clientId: clientA, csv: tampered }, tokenA))).toBe('BAD_USER_INPUT');
    expect(await holdings()).toHaveLength(1);
  });

  it('lists at most 10 row errors and counts the rest', async () => {
    const csv = ['ticker,shares,cost_per_share', ...Array.from({ length: 15 }, () => 'X1,1,1')].join('\n');
    const r = await gql(IMPORT, { clientId: clientA, csv }, tokenA);
    const msg = r.errors?.[0]?.message as string;
    expect(msg.match(/Row \d+:/g)).toHaveLength(10);
    expect(msg).toMatch(/And 5 more\./);
  });

  it('rejects more than 100 000 characters before parsing', async () => {
    const csv = 'x'.repeat(100_001);
    expect(code(await gql(PREVIEW, { clientId: clientA, csv }, tokenA))).toBe('BAD_USER_INPUT');
    expect(code(await gql(IMPORT, { clientId: clientA, csv }, tokenA))).toBe('BAD_USER_INPUT');
  });

  it('accepts a 500-row file that is large once JSON-escaped, and rejects 501 rows', async () => {
    const row = (i: number) => `AAPL,1,${i + 1}`;
    const csv = (n: number) =>
      'ticker,shares,cost_per_share\r\n' + Array.from({ length: n }, (_, i) => row(i)).join('\r\n');
    const ok = await gql(IMPORT, { clientId: clientA, csv: csv(500) }, tokenA);
    expect(ok.errors).toBeUndefined();
    expect(ok.data.importHoldings.imported).toBe(500);
    expect(code(await gql(IMPORT, { clientId: clientA, csv: csv(501) }, tokenA))).toBe('BAD_USER_INPUT');
  });

  it("another advisor's client is NOT_FOUND for preview and import, and nothing is written", async () => {
    const csv = 'ticker,shares,cost_per_share\nMSFT,5,300\n';
    expect(code(await gql(PREVIEW, { clientId: clientA, csv }, tokenB))).toBe('NOT_FOUND');
    expect(code(await gql(IMPORT, { clientId: clientA, csv }, tokenB))).toBe('NOT_FOUND');
    expect(code(await gql(IMPORT, { clientId: clientA, csv: 'junk' }, tokenB))).toBe('NOT_FOUND'); // owner check first
    expect(await holdings()).toHaveLength(1);
  });

  it('requires a signed-in advisor', async () => {
    const r = await gql(IMPORT, { clientId: clientA, csv: 'a' });
    expect(code(r)).toBe('UNAUTHENTICATED');
  });

  it('throttles import to 10 a minute', async () => {
    const csv = 'ticker,shares,cost_per_share\nMSFT,1,1\n';
    const codes: (string | undefined)[] = [];
    for (let i = 0; i < 12; i++) codes.push(code(await gql(IMPORT, { clientId: clientA, csv }, tokenA)));
    expect(codes.slice(0, 10).every((c) => c === undefined)).toBe(true);
    expect(codes.slice(10).every((c) => c !== undefined)).toBe(true);
  });

  it('ignores empty rows such as the ,, Excel leaves at the end, and imports the rest', async () => {
    const csv = 'ticker,shares,cost_per_share\r\nMSFT,5,300\r\n,,\r\n   \r\n,,\r\n';
    const p = (await gql(PREVIEW, { clientId: clientA, csv }, tokenA)).data.previewHoldingsImport;
    expect(p).toMatchObject({ validCount: 1, errorCount: 0 });
    const r = await gql(IMPORT, { clientId: clientA, csv }, tokenA);
    expect(r.data.importHoldings.imported).toBe(1);
  });

  it('rejects a merge that would pass the share limit, naming the ticker, in import and in add', async () => {
    await gql(
      ADD_HOLDING,
      {
        input: {
          clientId: clientA,
          ticker: 'BIG',
          shares: 1e12,
          costBasisPerShare: 1,
        },
      },
      tokenA,
    );
    const r = await gql(
      IMPORT,
      {
        clientId: clientA,
        csv: 'ticker,shares,cost_per_share\nMSFT,1,1\nBIG,1,1\n',
      },
      tokenA,
    );
    expect(code(r)).toBe('BAD_USER_INPUT');
    expect(r.errors?.[0]?.message).toMatch(/BIG/);
    expect((await holdings()).map((h) => h.ticker)).toEqual(['AAPL', 'BIG']); // MSFT not written
    const add = await gql(
      ADD_HOLDING,
      {
        input: {
          clientId: clientA,
          ticker: 'BIG',
          shares: 1,
          costBasisPerShare: 1,
        },
      },
      tokenA,
    );
    expect(code(add)).toBe('BAD_USER_INPUT');
    expect(add.errors?.[0]?.message).toMatch(/BIG/);
  });

  it('rejects a GraphQL query document over 10 000 characters, but not a large variable', async () => {
    const long = await gql(`query { __typename } # ${'x'.repeat(10_000)}`);
    expect(code(long)).toBe('BAD_USER_INPUT');
    expect(long.errors?.[0]?.message).toMatch(/too long/);
    const csv = 'ticker,shares,cost_per_share\n' + 'MSFT,1,1\n'.repeat(400);
    expect((await gql(PREVIEW, { clientId: clientA, csv }, tokenA)).errors).toBeUndefined();
  });
});
