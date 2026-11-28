import { Connection, MessageCompiledInstruction, VersionedTransaction } from '@solana/web3.js';
import type { TransactionInspection } from '../../../shared/contracts';

export const PROGRAM_IDS = {
  SYSTEM: '11111111111111111111111111111111',
  TOKEN: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  COMPUTE_BUDGET: 'ComputeBudget111111111111111111111111111111',
  MEMO: 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
  // Jupiter aggregator v6 - verify against Jupiter docs before relying on it
  JUPITER_V6: 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',
} as const;

const BENIGN_PROGRAMS = new Set<string>([PROGRAM_IDS.COMPUTE_BUDGET, PROGRAM_IDS.MEMO]);
const SWAP_PROGRAMS = new Set<string>([PROGRAM_IDS.JUPITER_V6]);
const LAMPORTS_PER_SOL = 1_000_000_000;
const RPC_URL = process.env.SOLANA_RPC_URL ?? 'https://api.devnet.solana.com';

/** Thrown for malformed / undeserializable transaction data (the controller maps this to HTTP 400). */
export class InvalidTransactionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidTransactionError';
  }
}

// ---- Solana connection (Devnet by default) ----
type SimConnection = Pick<Connection, 'simulateTransaction'>;
let connection: SimConnection | null = null;

export function getConnection(): SimConnection {
  if (!connection) connection = new Connection(RPC_URL, 'confirmed');
  return connection;
}
/** For tests or custom RPC injection. */
export function setSolanaConnection(c: SimConnection | null): void {
  connection = c;
}

function parse(base64: string): VersionedTransaction {
  if (typeof base64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0) {
    throw new InvalidTransactionError('transactionBase64 is not valid base64');
  }
  try {
    const tx = VersionedTransaction.deserialize(Buffer.from(base64, 'base64'));
    if (tx.message.compiledInstructions.length === 0) throw new Error('empty');
    return tx;
  } catch {
    throw new InvalidTransactionError('Could not deserialize transaction: malformed or empty transaction data');
  }
}

interface Classified {
  solTransfers: { from: string; to: string; sol: number }[];
  splTransfers: { mint: string | null }[];
  swaps: number;
  unsupported: string[]; // human-readable descriptions
  benign: number;
}

function classify(ixs: MessageCompiledInstruction[], keys: string[]): Classified {
  const out: Classified = { solTransfers: [], splTransfers: [], swaps: 0, unsupported: [], benign: 0 };
  for (const ix of ixs) {
    const programId = keys[ix.programIdIndex];
    const accounts = ix.accountKeyIndexes.map((i) => keys[i]);
    if (!programId || accounts.some((a) => a === undefined)) {
      out.unsupported.push('Instruction uses address-lookup-table accounts, which are not resolved in this version');
      continue;
    }
    const data = Buffer.from(ix.data);

    if (programId === PROGRAM_IDS.SYSTEM) {
      // SystemInstruction::Transfer = 2, then u64 lamports
      if (data.length === 12 && data.readUInt32LE(0) === 2 && accounts.length >= 2) {
        out.solTransfers.push({ from: accounts[0], to: accounts[1], sol: Number(data.readBigUInt64LE(4)) / LAMPORTS_PER_SOL });
      } else {
        const idx = data.length >= 4 ? data.readUInt32LE(0) : 'unknown';
        out.unsupported.push(`Unsupported System Program instruction (index ${idx})`);
      }
    } else if (programId === PROGRAM_IDS.TOKEN) {
      const op = data.length ? data[0] : -1;
      if (op === 3 && data.length === 9) out.splTransfers.push({ mint: null });
      else if (op === 12 && data.length === 10 && accounts.length >= 4) out.splTransfers.push({ mint: accounts[1] });
      else out.unsupported.push(`Unsupported Token Program instruction (opcode ${op}) - approvals/authority changes are not allowed`);
    } else if (SWAP_PROGRAMS.has(programId)) {
      out.swaps += 1;
    } else if (BENIGN_PROGRAMS.has(programId)) {
      out.benign += 1;
    } else {
      out.unsupported.push(`Instruction from unrecognised program ${programId}`);
    }
  }
  return out;
}

async function simulate(tx: VersionedTransaction): Promise<TransactionInspection['simulation']> {
  try {
    const { value } = await getConnection().simulateTransaction(tx, {
      sigVerify: false, // agent-proposed transactions are not signed yet
      replaceRecentBlockhash: true,
      commitment: 'confirmed',
    });
    return {
      attempted: true,
      success: !value.err,
      error: value.err ? JSON.stringify(value.err) : null,
      logs: value.logs ?? [],
    };
  } catch (e) {
    // RPC trouble: we could not verify, which is different from "the chain says it fails".
    return { attempted: true, success: null, error: e instanceof Error ? e.message : String(e), logs: [] };
  }
}

/**
 * Agreed shared interface. Decodes a base64 serialized Solana transaction, extracts what it does,
 * and simulates it. Throws InvalidTransactionError for malformed data.
 * Never claims `supported: true` unless the transaction is exactly one native SOL transfer
 * (plus optional compute-budget / memo instructions).
 */
export async function inspectTransaction(transactionBase64: string): Promise<TransactionInspection> {
  const tx = parse(transactionBase64);
  const keys = tx.message.staticAccountKeys.map((k) => k.toBase58());
  const feePayer = keys[0] ?? null;
  const c = classify(tx.message.compiledInstructions, keys);

  const programIds = [
    ...new Set(
      tx.message.compiledInstructions.map((ix) => keys[ix.programIdIndex]).filter((p): p is string => Boolean(p)),
    ),
  ];
  const warnings: string[] = [...c.unsupported];
  const simulation = await simulate(tx);
  if (simulation.success === false) warnings.push(`Simulation failed: ${simulation.error}`);
  if (simulation.success === null) warnings.push(`Simulation could not be completed: ${simulation.error}`);

  const base = { programIds, simulation };

  // Exactly one SOL transfer, nothing else of consequence
  if (c.unsupported.length === 0 && c.solTransfers.length === 1 && c.splTransfers.length === 0 && c.swaps === 0) {
    const t = c.solTransfers[0];
    return { supported: true, transactionType: 'SOL_TRANSFER', sender: t.from, recipient: t.to, asset: 'SOL', amountSol: t.sol, warnings, ...base };
  }

  // Single token transfer: detected, but recipient/amount are not decoded in this version
  if (c.unsupported.length === 0 && c.solTransfers.length === 0 && c.splTransfers.length === 1 && c.swaps === 0) {
    warnings.push('SPL token transfer detected; recipient and amount are not decoded in this version');
    return { supported: false, transactionType: 'SPL_TOKEN_TRANSFER', sender: feePayer, recipient: null, asset: c.splTransfers[0].mint, amountSol: null, warnings, ...base };
  }

  // Single recognised swap router call
  if (c.unsupported.length === 0 && c.solTransfers.length === 0 && c.splTransfers.length === 0 && c.swaps === 1) {
    warnings.push('Swap detected; amounts cannot be verified from instruction data');
    return { supported: false, transactionType: 'SWAP', sender: feePayer, recipient: null, asset: null, amountSol: null, warnings, ...base };
  }

  const valueActions = c.solTransfers.length + c.splTransfers.length + c.swaps;
  if (valueActions === 0 && c.unsupported.length === 0) {
    warnings.push('No recognised value transfer found in transaction');
    return { supported: false, transactionType: 'UNKNOWN', sender: feePayer, recipient: null, asset: null, amountSol: null, warnings, ...base };
  }

  // Multiple or mixed actions: list every SOL transfer so a reviewer can see what was smuggled in.
  for (const t of c.solTransfers) warnings.push(`SOL transfer of ${t.sol} SOL from ${t.from} to ${t.to}`);
  if (c.splTransfers.length) warnings.push(`${c.splTransfers.length} SPL token transfer(s) present`);
  if (c.swaps) warnings.push(`${c.swaps} swap instruction(s) present`);
  warnings.push('Transaction combines multiple or unsupported actions');
  return { supported: false, transactionType: 'COMPLEX', sender: feePayer, recipient: null, asset: null, amountSol: null, warnings, ...base };
}
