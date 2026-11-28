import { Keypair, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import type { TransactionInspection } from '../../shared/contracts';
import { loadPolicyConfig } from '../src/security/policyEngine';
import type { PolicyConfig } from '../src/security/types';

const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const SYSTEM_PROGRAM = '11111111111111111111111111111111';

export const pk = () => Keypair.generate().publicKey;
export const A = pk();
export const B = pk();
export const PAYER = pk();

/** Policy used by mocked tests: 1 SOL max, no recipient allowlist. */
export const testPolicy = (env: Record<string, string> = {}): PolicyConfig => loadPolicyConfig({ MAX_SOL_PER_TX: '1', ...env } as NodeJS.ProcessEnv);

/** A fake (mocked) inspection result: a clean 0.1 SOL transfer to A with a successful simulation. */
export const fakeInspection = (over: Partial<TransactionInspection> = {}): TransactionInspection => ({
  supported: true,
  transactionType: 'SOL_TRANSFER',
  sender: PAYER.toBase58(),
  recipient: A.toBase58(),
  asset: 'SOL',
  amountSol: 0.1,
  programIds: [SYSTEM_PROGRAM],
  simulation: { attempted: true, success: true, error: null, logs: [] },
  warnings: [],
  ...over,
});

export const intentFor = (over: Partial<{ amountSol: number; recipient: string }> = {}) => ({
  action: 'TRANSFER' as const,
  asset: 'SOL' as const,
  amountSol: 0.1,
  recipient: A.toBase58(),
  ...over,
});

// ---- real transaction builders (used by the Solana module tests) ----
export function buildTx(instructions: TransactionInstruction[]): string {
  const msg = new TransactionMessage({ payerKey: PAYER, recentBlockhash: pk().toBase58(), instructions }).compileToV0Message();
  return Buffer.from(new VersionedTransaction(msg).serialize()).toString('base64');
}

export const transfer = (to: PublicKey, sol: number) =>
  SystemProgram.transfer({ fromPubkey: PAYER, toPubkey: to, lamports: Math.round(sol * 1e9) });

export const splTransferChecked = (amount = 10) => {
  const data = Buffer.alloc(10);
  data[0] = 12;
  data.writeBigUInt64LE(BigInt(amount * 1e6), 1);
  data[9] = 6;
  return new TransactionInstruction({
    programId: new PublicKey(TOKEN_PROGRAM),
    keys: [pk(), pk(), pk(), PAYER].map((k) => ({ pubkey: k, isSigner: false, isWritable: true })),
    data,
  });
};

export const splApprove = () =>
  new TransactionInstruction({
    programId: new PublicKey(TOKEN_PROGRAM),
    keys: [pk(), pk(), PAYER].map((k) => ({ pubkey: k, isSigner: false, isWritable: true })),
    data: Buffer.from([4, 0, 0, 0, 0, 0, 0, 0, 0]),
  });

export const unknownProgramIx = () =>
  new TransactionInstruction({ programId: pk(), keys: [{ pubkey: PAYER, isSigner: true, isWritable: true }], data: Buffer.from([1]) });