import { SystemProgram } from '@solana/web3.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { InvalidTransactionError, inspectTransaction, setSolanaConnection } from '../src/solana/inspectTransaction';
import { A, B, PAYER, buildTx, pk, splApprove, splTransferChecked, transfer, unknownProgramIx } from './helpers';

let sim: () => unknown;
beforeEach(() => {
  sim = () => ({ value: { err: null, logs: ['Program 111 success'], unitsConsumed: 150 } });
  setSolanaConnection({ simulateTransaction: async () => sim() } as never);
});

describe('inspectTransaction (shared interface)', () => {
  it('decodes a native SOL transfer', async () => {
    const r = await inspectTransaction(buildTx([transfer(A, 0.1)]));
    expect(r).toMatchObject({
      supported: true,
      transactionType: 'SOL_TRANSFER',
      sender: PAYER.toBase58(),
      recipient: A.toBase58(),
      asset: 'SOL',
      amountSol: 0.1,
      programIds: [SystemProgram.programId.toBase58()],
      simulation: { attempted: true, success: true, error: null, logs: ['Program 111 success'] },
    });
  });

  it('returns exactly the agreed fields', async () => {
    const r = await inspectTransaction(buildTx([transfer(A, 0.1)]));
    expect(Object.keys(r).sort()).toEqual(
      ['amountSol', 'asset', 'programIds', 'recipient', 'sender', 'simulation', 'supported', 'transactionType', 'warnings'],
    );
  });

  it('maps a failed simulation', async () => {
    sim = () => ({ value: { err: 'InsufficientFundsForFee', logs: [] } });
    const r = await inspectTransaction(buildTx([transfer(A, 0.1)]));
    expect(r.simulation).toMatchObject({ attempted: true, success: false });
    expect(r.warnings.join(' ')).toContain('Simulation failed');
  });

  it('maps RPC errors to success=null (unverified)', async () => {
    sim = () => {
      throw new Error('fetch failed');
    };
    const r = await inspectTransaction(buildTx([transfer(A, 0.1)]));
    expect(r.simulation).toMatchObject({ attempted: true, success: null, error: 'fetch failed' });
  });

  it('flags multiple transfers as COMPLEX and lists each in warnings', async () => {
    const r = await inspectTransaction(buildTx([transfer(A, 0.1), transfer(B, 0.2)]));
    expect(r.supported).toBe(false);
    expect(r.transactionType).toBe('COMPLEX');
    expect(r.warnings.filter((w) => w.startsWith('SOL transfer'))).toHaveLength(2);
  });

  it('detects SPL transfers without claiming support', async () => {
    const r = await inspectTransaction(buildTx([splTransferChecked()]));
    expect(r).toMatchObject({ supported: false, transactionType: 'SPL_TOKEN_TRANSFER', recipient: null, amountSol: null });
  });

  it('treats unknown programs and token approvals as unsupported', async () => {
    const r = await inspectTransaction(buildTx([transfer(A, 0.1), unknownProgramIx(), splApprove()]));
    expect(r.supported).toBe(false);
    expect(r.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('rejects malformed data', async () => {
    await expect(inspectTransaction('not base64!!')).rejects.toBeInstanceOf(InvalidTransactionError);
    await expect(inspectTransaction('AAAA')).rejects.toBeInstanceOf(InvalidTransactionError);
  });
});
