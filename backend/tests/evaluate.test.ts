// MOCKED tests: the Solana inspection module is replaced with fake results. No network access.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/server';
import { InvalidTransactionError } from '../src/solana/inspectTransaction';
import type { TransactionInspection } from '../src/security/types';
import { A, B, fakeInspection, intentFor, testPolicy } from './helpers';

const appWith = (inspection: TransactionInspection | (() => Promise<TransactionInspection>)) =>
  createApp({ policy: testPolicy(), inspect: typeof inspection === 'function' ? inspection : async () => inspection });

const post = (app: ReturnType<typeof createApp>, body: unknown) => request(app).post('/api/evaluate').send(body as object);
const valid = (over: Record<string, unknown> = {}) => ({ userIntent: intentFor(), transactionBase64: 'AAAA', ...over });

describe('POST /api/evaluate - required cases (mocked inspection)', () => {
  it('1. matching SOL transfer -> ALLOW', async () => {
    const res = await post(appWith(fakeInspection()), valid());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ decision: 'ALLOW', intentMatch: true, intentStatus: 'MATCH', requiresHumanReview: false });
    expect(res.body.inspection.recipient).toBe(A.toBase58());
  });

  it('2. wrong recipient -> BLOCK', async () => {
    const res = await post(appWith(fakeInspection({ recipient: B.toBase58() })), valid());
    expect(res.body).toMatchObject({ decision: 'BLOCK', intentMatch: false });
    expect(res.body.reasons).toContain('Transaction recipient does not match requested recipient');
  });

  it('3. wrong amount -> BLOCK', async () => {
    const res = await post(appWith(fakeInspection({ amountSol: 0.2 })), valid());
    expect(res.body.decision).toBe('BLOCK');
    expect(res.body.reasons).toContain('Transaction amount does not match requested amount');
  });

  it('4. amount above maximum policy -> BLOCK', async () => {
    const res = await post(appWith(fakeInspection({ amountSol: 5 })), valid({ userIntent: intentFor({ amountSol: 5 }) }));
    expect(res.body.decision).toBe('BLOCK');
    expect(res.body.intentMatch).toBe(true); // it matched; the policy limit is what blocked it
  });

  it('5. unsupported transaction -> REVIEW', async () => {
    const res = await post(appWith(fakeInspection({ supported: false, transactionType: 'COMPLEX', recipient: null, amountSol: null, sender: null, asset: null })), valid());
    expect(res.body).toMatchObject({ decision: 'REVIEW', requiresHumanReview: true, intentMatch: false });
  });

  it('6. missing inspection data -> REVIEW', async () => {
    const res = await post(appWith(fakeInspection({ recipient: null, amountSol: null })), valid());
    expect(res.body.decision).toBe('REVIEW');
  });

  it('7. failed simulation -> BLOCK', async () => {
    const res = await post(appWith(fakeInspection({ simulation: { attempted: true, success: false, error: '"InsufficientFundsForRent"', logs: [] } })), valid());
    expect(res.body.decision).toBe('BLOCK');
  });

  it('8. invalid request bodies -> 400', async () => {
    const app = appWith(fakeInspection());
    const bad: unknown[] = [
      {},
      valid({ userIntent: 'Send 0.1 SOL' }), // old string format
      valid({ userIntent: { ...intentFor(), action: 'SWAP' } }),
      valid({ userIntent: { ...intentFor(), asset: 'USDC' } }),
      valid({ userIntent: { ...intentFor(), amountSol: -1 } }),
      valid({ userIntent: { ...intentFor(), amountSol: 0 } }),
      valid({ userIntent: { ...intentFor(), amountSol: '0.1' } }),
      valid({ userIntent: { ...intentFor(), amountSol: 0.0000000001 } }),
      valid({ userIntent: { ...intentFor(), recipient: 'EXPECTED_RECIPIENT_ADDRESS' } }),
      valid({ transactionBase64: undefined }),
      valid({ transactionBase64: 'not base64!!' }),
      valid({ transactionBase64: '' }),
    ];
    for (const body of bad) {
      const res = await post(app, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    const badJson = await request(app).post('/api/evaluate').set('Content-Type', 'application/json').send('{oops');
    expect(badJson.status).toBe(400);
    expect(badJson.body.error.code).toBe('INVALID_JSON');
  });
});

describe('error handling', () => {
  it('undeserializable transaction -> 400 INVALID_TRANSACTION', async () => {
    const res = await post(appWith(async () => { throw new InvalidTransactionError('malformed'); }), valid());
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_TRANSACTION');
  });
  it('inspector crash -> 502, never ALLOW, server stays up', async () => {
    const app = appWith(async () => { throw new Error('boom'); });
    const res = await post(app, valid());
    expect(res.status).toBe(502);
    expect(res.body.decision).toBeUndefined();
    expect((await request(app).get('/api/health')).status).toBe(200);
  });
  it('inspector returning nothing -> 502', async () => {
    const res = await post(appWith((async () => null) as never), valid());
    expect(res.status).toBe(502);
  });
});

describe('server basics', () => {
  const app = appWith(fakeInspection());
  it('GET /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
  it('unknown route -> 404', async () => {
    expect((await request(app).get('/api/nope')).status).toBe(404);
  });
  it('CORS allows the local Vite frontend', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });
  it('refuses a Mainnet RPC URL', () => {
    const prev = process.env.SOLANA_RPC_URL;
    process.env.SOLANA_RPC_URL = 'https://api.mainnet-beta.solana.com';
    expect(() => createApp()).toThrow(/Devnet only/);
    if (prev === undefined) delete process.env.SOLANA_RPC_URL;
    else process.env.SOLANA_RPC_URL = prev;
  });
});