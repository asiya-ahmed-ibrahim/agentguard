import { describe, expect, it } from 'vitest';
import { verifyIntent } from '../src/security/intentVerifier';
import { evaluatePolicy, loadPolicyConfig } from '../src/security/policyEngine';
import type { TransactionInspection } from '../src/security/types';
import { A, B, fakeInspection, intentFor, pk, testPolicy } from './helpers';

const run = (inspection: Partial<TransactionInspection>, intent = intentFor(), policy = testPolicy()) =>
  evaluatePolicy(inspection, verifyIntent(intent, inspection), policy);

describe('policy engine decisions', () => {
  it('ALLOW: matching, supported, in-limit, simulation succeeded', () => {
    expect(run(fakeInspection())).toEqual({ decision: 'ALLOW', reasons: ['Transaction matches the requested intent and passes all policy checks'] });
  });
  it('BLOCK: wrong recipient', () => {
    const r = run(fakeInspection({ recipient: B.toBase58() }));
    expect(r.decision).toBe('BLOCK');
    expect(r.reasons).toContain('Transaction recipient does not match requested recipient');
  });
  it('BLOCK: wrong amount', () => {
    expect(run(fakeInspection({ amountSol: 0.2 })).decision).toBe('BLOCK');
  });
  it('BLOCK: amount above the maximum, even when it matches the intent', () => {
    const r = run(fakeInspection({ amountSol: 5 }), intentFor({ amountSol: 5 }));
    expect(r.decision).toBe('BLOCK');
    expect(r.reasons.join(' ')).toContain('exceeds the maximum allowed 1 SOL');
  });
  it('limit is configurable and exactly-at-limit is allowed', () => {
    expect(run(fakeInspection({ amountSol: 1 }), intentFor({ amountSol: 1 })).decision).toBe('ALLOW');
    const strict = testPolicy({ MAX_SOL_PER_TX: '0.05' });
    expect(run(fakeInspection(), intentFor(), strict).decision).toBe('BLOCK');
  });
  it('REVIEW: unsupported transaction', () => {
    const r = run(fakeInspection({ supported: false, transactionType: 'COMPLEX', recipient: null, amountSol: null, sender: null, asset: null }));
    expect(r.decision).toBe('REVIEW');
  });
  it('REVIEW: missing inspection data (never ALLOW)', () => {
    const r = run(fakeInspection({ recipient: null }));
    expect(r.decision).toBe('REVIEW');
    expect(r.reasons.join(' ')).toContain('Required inspection data is missing: recipient');
  });
  it('REVIEW: empty inspection object', () => {
    expect(run({}).decision).toBe('REVIEW');
  });
  it('BLOCK: simulation explicitly failed', () => {
    const r = run(fakeInspection({ simulation: { attempted: true, success: false, error: 'InsufficientFunds', logs: [] } }));
    expect(r.decision).toBe('BLOCK');
    expect(r.reasons.join(' ')).toContain('Simulation failed: InsufficientFunds');
  });
  it('REVIEW: simulation unknown or not attempted', () => {
    expect(run(fakeInspection({ simulation: { attempted: true, success: null, error: 'timeout', logs: [] } })).decision).toBe('REVIEW');
    expect(run(fakeInspection({ simulation: { attempted: false, success: null, error: null, logs: [] } })).decision).toBe('REVIEW');
  });
  it('BLOCK: unapproved program', () => {
    const r = run(fakeInspection({ programIds: ['11111111111111111111111111111111', pk().toBase58()] }));
    expect(r.decision).toBe('BLOCK');
  });
  it('BLOCK beats REVIEW when both apply', () => {
    expect(run(fakeInspection({ recipient: B.toBase58(), simulation: { attempted: true, success: null, error: null, logs: [] } })).decision).toBe('BLOCK');
  });
  it('optional recipient allowlist', () => {
    const policy = testPolicy({ APPROVED_RECIPIENTS: B.toBase58() });
    expect(run(fakeInspection(), intentFor(), policy).decision).toBe('BLOCK'); // A is not on the list
    const ok = testPolicy({ APPROVED_RECIPIENTS: `${A.toBase58()},${B.toBase58()}` });
    expect(run(fakeInspection(), intentFor(), ok).decision).toBe('ALLOW');
  });
});

describe('loadPolicyConfig', () => {
  it('defaults to 1 SOL', () => {
    expect(loadPolicyConfig({} as NodeJS.ProcessEnv)).toMatchObject({ maxTransferSol: 1, maxTransferLamports: 1_000_000_000 });
  });
  it.each(['abc', '0', '-1', '1.0000000001'])('rejects invalid MAX_SOL_PER_TX=%s', (v) => {
    expect(() => loadPolicyConfig({ MAX_SOL_PER_TX: v } as NodeJS.ProcessEnv)).toThrow(/MAX_SOL_PER_TX/);
  });
});