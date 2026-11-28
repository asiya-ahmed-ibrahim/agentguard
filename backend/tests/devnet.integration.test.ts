// REAL Devnet tests. Skipped by default. Run with:  RUN_DEVNET_TESTS=1 npm test
// They build an unsigned transfer from a throwaway keypair and simulate it on Devnet.
// The payer has no SOL, so simulation is expected to FAIL - which is the correct result to see.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/server';
import { inspectTransaction, setSolanaConnection } from '../src/solana/inspectTransaction';
import { A, PAYER, buildTx, intentFor, transfer } from './helpers';

describe.skipIf(!process.env.RUN_DEVNET_TESTS)('Devnet integration (real RPC)', () => {
  setSolanaConnection(null); // use the real Devnet connection

  it('inspects and simulates a real unsigned SOL transfer', async () => {
    const r = await inspectTransaction(buildTx([transfer(A, 0.1)]));
    expect(r).toMatchObject({ supported: true, transactionType: 'SOL_TRANSFER', sender: PAYER.toBase58(), recipient: A.toBase58(), amountSol: 0.1 });
    expect(r.simulation.attempted).toBe(true);
  }, 30_000);

  it('end-to-end: an unfunded payer is never ALLOWed', async () => {
    const res = await request(createApp()).post('/api/evaluate').send({ userIntent: intentFor(), transactionBase64: buildTx([transfer(A, 0.1)]) });
    expect(res.status).toBe(200);
    expect(res.body.decision).not.toBe('ALLOW');
  }, 30_000);
});