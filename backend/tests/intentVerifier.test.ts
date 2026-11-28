import { describe, expect, it } from 'vitest';
import type { TransactionInspection } from '../../shared/contracts';
import { solToLamports, verifyIntent } from '../src/security/intentVerifier';
import { A, B, fakeInspection, intentFor } from './helpers';

const insp = (over: Partial<TransactionInspection> = {}): TransactionInspection => fakeInspection(over);

describe('solToLamports', () => {
  it('converts valid SOL values to exact integer lamports', () => {
    expect(solToLamports(0)).toBe(0);
    expect(solToLamports(0.1)).toBe(100_000_000);
    expect(solToLamports(1)).toBe(1_000_000_000);
    expect(solToLamports(0.000000001)).toBe(1);
  });

  it.each([-1, NaN, Infinity, '0.1', null, undefined, 0.0000000001, 1e10])(
    'returns null for invalid value %s',
    (value) => {
      expect(solToLamports(value)).toBeNull();
    },
  );
});

describe('verifyIntent', () => {
  it('returns MATCH when type, support, asset, amount, and recipient match', () => {
    const res = verifyIntent(intentFor(), insp());
    expect(res).toEqual({ status: 'MATCH', mismatches: [], uncertainties: [] });
  });

  it('returns MISMATCH on wrong recipient', () => {
    const res = verifyIntent(intentFor(), insp({ recipient: B.toBase58() }));
    expect(res.status).toBe('MISMATCH');
    expect(res.mismatches).toContain('Transaction recipient does not match requested recipient');
  });

  it('returns MISMATCH on wrong amount', () => {
    const res = verifyIntent(intentFor({ amountSol: 0.2 }), insp({ amountSol: 0.1 }));
    expect(res.status).toBe('MISMATCH');
    expect(res.mismatches).toContain('Transaction amount does not match requested amount');
  });

  it('returns MISMATCH on wrong asset', () => {
    const res = verifyIntent(intentFor(), insp({ asset: 'USDC' }));
    expect(res.status).toBe('MISMATCH');
    expect(res.mismatches).toContain('Transaction asset does not match requested asset');
  });

  it('returns MISMATCH for known non-SOL transaction types', () => {
    expect(verifyIntent(intentFor(), insp({ supported: false, transactionType: 'SPL_TOKEN_TRANSFER' })).status).toBe('MISMATCH');
    expect(verifyIntent(intentFor(), insp({ supported: false, transactionType: 'SWAP' })).status).toBe('MISMATCH');
  });

  it('returns UNCERTAIN for COMPLEX, UNKNOWN, or missing inspection', () => {
    expect(verifyIntent(intentFor(), null).status).toBe('UNCERTAIN');
    expect(verifyIntent(intentFor(), undefined).status).toBe('UNCERTAIN');
    expect(verifyIntent(intentFor(), {}).status).toBe('UNCERTAIN');
    expect(verifyIntent(intentFor(), insp({ supported: false, transactionType: 'COMPLEX' })).status).toBe('UNCERTAIN');
    expect(verifyIntent(intentFor(), insp({ supported: false, transactionType: 'UNKNOWN' })).status).toBe('UNCERTAIN');
  });

  it('returns UNCERTAIN when SOL_TRANSFER is unsupported or missing required fields', () => {
    expect(verifyIntent(intentFor(), insp({ supported: false })).status).toBe('UNCERTAIN');
    expect(verifyIntent(intentFor(), insp({ asset: null })).status).toBe('UNCERTAIN');
    expect(verifyIntent(intentFor(), insp({ amountSol: null })).status).toBe('UNCERTAIN');
    expect(verifyIntent(intentFor(), insp({ recipient: null })).status).toBe('UNCERTAIN');
  });

  it('uses exact lamport comparison (handles floating-point representation)', () => {
    const res = verifyIntent(intentFor({ amountSol: 0.1 + 0.2 }), insp({ amountSol: 0.3 }));
    expect(res.status).toBe('MATCH');
  });

  it('treats base58 recipient comparison as case-sensitive', () => {
    const res = verifyIntent(intentFor({ recipient: A.toBase58() }), insp({ recipient: A.toBase58().toLowerCase() }));
    expect(res.status).toBe('MISMATCH');
  });
});
