import {
  PACKET_DATA_SIZE,
  SystemInstruction,
  SystemProgram,
  TransactionInstruction,
  VersionedTransaction,
} from "@solana/web3.js";
import type {
  PublicKey,
  RpcResponseAndContext,
  SimulatedTransactionResponse,
  SimulateTransactionConfig,
} from "@solana/web3.js";
import { getDevnetConnection } from "./connection";
import { TX_TYPE } from "./types";
import type { TransactionInspection } from "./types";

const LAMPORTS_PER_SOL = 1_000_000_000;
const DEFAULT_SIMULATION_TIMEOUT_MS = 15_000;

/** Anything with simulateTransaction. The real Devnet Connection fits; tests pass a mock. */
export interface SimulationClient {
  simulateTransaction(
    transaction: VersionedTransaction,
    config?: SimulateTransactionConfig,
  ): Promise<RpcResponseAndContext<SimulatedTransactionResponse>>;
}

export interface InspectOptions {
  /** Defaults to the Devnet connection. Mainly for tests. */
  connection?: SimulationClient;
  simulationTimeoutMs?: number;
}

type Simulation = TransactionInspection["simulation"];

const NOT_ATTEMPTED: Simulation = { attempted: false, success: null, error: null, logs: [] };

// ---------- helpers ----------

/** Strict Base64: standard alphabet, correct padding, and it must round-trip exactly. */
function decodeStrictBase64(input: string): Uint8Array | null {
  const value = input.trim();
  if (value.length === 0 || value.length % 4 !== 0) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  const bytes = Buffer.from(value, "base64");
  if (bytes.toString("base64") !== value) return null;
  return new Uint8Array(bytes);
}

/** JSON.stringify that does not crash on bigint (RPC errors can contain them). */
function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value, (_key, v) => (typeof v === "bigint" ? v.toString() : v)) ?? String(value);
  } catch {
    return String(value);
  }
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : safeStringify(e);
}

function result(
  partial: Partial<TransactionInspection> & Pick<TransactionInspection, "transactionType">,
): TransactionInspection {
  return {
    supported: false,
    sender: null,
    recipient: null,
    asset: null,
    amountSol: null,
    programIds: [],
    simulation: { ...NOT_ATTEMPTED },
    warnings: [],
    ...partial,
  };
}

// ---------- message analysis (no network) ----------

type Analysis = Pick<
  TransactionInspection,
  "supported" | "transactionType" | "sender" | "recipient" | "asset" | "amountSol" | "programIds" | "warnings"
>;

function unsupported(programIds: string[], warnings: string[]): Analysis {
  return {
    supported: false,
    transactionType: TX_TYPE.UNSUPPORTED,
    sender: null,
    recipient: null,
    asset: null,
    amountSol: null,
    programIds,
    warnings,
  };
}

function analyze(tx: VersionedTransaction): Analysis {
  const message = tx.message;

  if (message.version !== "legacy" && message.version !== 0) {
    return unsupported([], [
      `Transaction message version "${String(message.version)}" is not supported; nothing was inspected.`,
    ]);
  }

  const keys: PublicKey[] = message.staticAccountKeys;
  const instructions = message.compiledInstructions;
  const warnings: string[] = [];

  if (message.addressTableLookups && message.addressTableLookups.length > 0) {
    warnings.push("Transaction uses address lookup tables; accounts loaded from them are not resolved.");
  }

  if (instructions.length === 0) {
    return unsupported([], [...warnings, "Transaction contains no instructions."]);
  }

  // Collect program IDs (only from accounts we can actually resolve).
  const programIds: string[] = [];
  for (const ix of instructions) {
    const programKey = keys[ix.programIdIndex];
    if (!programKey) {
      return unsupported(programIds, [...warnings, "An instruction references a program that could not be resolved."]);
    }
    const id = programKey.toBase58();
    if (!programIds.includes(id)) programIds.push(id);
  }

  // MVP rule: exactly ONE instruction, and it must be a System Program transfer.
  if (instructions.length !== 1) {
    return unsupported(programIds, [
      ...warnings,
      `Transaction has ${instructions.length} instructions; only a single native SOL transfer is supported.`,
    ]);
  }

  const ix = instructions[0];
  const programKey = keys[ix.programIdIndex];
  if (!programKey.equals(SystemProgram.programId)) {
    return unsupported(programIds, [
      ...warnings,
      `Instruction uses program ${programKey.toBase58()}, which is not supported.`,
    ]);
  }

  const accountKeys: PublicKey[] = [];
  for (const index of ix.accountKeyIndexes) {
    const key = keys[index];
    if (!key) {
      return unsupported(programIds, [...warnings, "Instruction accounts could not be fully resolved."]);
    }
    accountKeys.push(key);
  }

  const instruction = new TransactionInstruction({
    programId: programKey,
    keys: accountKeys.map((pubkey, i) => ({
      pubkey,
      isSigner: ix.accountKeyIndexes[i] < message.header.numRequiredSignatures,
      isWritable: true,
    })),
    data: Buffer.from(ix.data),
  });

  let instructionType: string;
  try {
    instructionType = SystemInstruction.decodeInstructionType(instruction);
  } catch (e) {
    return unsupported(programIds, [...warnings, `System Program instruction could not be decoded: ${errorMessage(e)}`]);
  }
  if (instructionType !== "Transfer") {
    return unsupported(programIds, [
      ...warnings,
      `System Program instruction "${instructionType}" is not supported; only "Transfer" is.`,
    ]);
  }

  let decoded: { fromPubkey: PublicKey; toPubkey: PublicKey; lamports: bigint };
  try {
    decoded = SystemInstruction.decodeTransfer(instruction);
  } catch (e) {
    return unsupported(programIds, [...warnings, `Transfer instruction could not be decoded: ${errorMessage(e)}`]);
  }

  if (decoded.lamports > BigInt(Number.MAX_SAFE_INTEGER)) {
    return unsupported(programIds, [
      ...warnings,
      "Transfer amount is too large to represent exactly; amount was not reported.",
    ]);
  }

  const sender = decoded.fromPubkey.toBase58();
  const senderIndex = ix.accountKeyIndexes[0];
  if (senderIndex >= message.header.numRequiredSignatures) {
    warnings.push("Sender is not a required signer of this transaction.");
  }
  if (!keys[0].equals(decoded.fromPubkey)) {
    warnings.push("Fee payer is different from the sender.");
  }
  if (decoded.lamports === 0n) {
    warnings.push("Transfer amount is 0.");
  }

  return {
    supported: true,
    transactionType: TX_TYPE.SOL_TRANSFER,
    sender,
    recipient: decoded.toPubkey.toBase58(),
    asset: "SOL",
    amountSol: Number(decoded.lamports) / LAMPORTS_PER_SOL,
    programIds,
    warnings,
  };
}

// ---------- simulation (Devnet RPC, read-only) ----------

async function simulate(
  tx: VersionedTransaction,
  client: SimulationClient,
  timeoutMs: number,
): Promise<Simulation> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Simulation timed out after ${timeoutMs} ms`)), timeoutMs);
    });
    // sigVerify:false  -> unsigned transactions can be simulated.
    // replaceRecentBlockhash:true -> an old or missing blockhash does not fail the simulation.
    // Consequence: success does NOT prove the original blockhash/signatures are valid.
    const response = await Promise.race([
      client.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" }),
      timeout,
    ]);
    const { err, logs } = response.value;
    if (err !== null && err !== undefined) {
      return {
  attempted: true,
  success: false,
  error: typeof err === "string" ? err : safeStringify(err),
  logs: logs ?? [],
};
    }
    return { attempted: true, success: true, error: null, logs: logs ?? [] };
  } catch (e) {
    // The RPC gave no verdict (network error, timeout, RPC error): result unknown, NOT a failure.
    return { attempted: true, success: null, error: `Simulation could not be completed: ${errorMessage(e)}`, logs: [] };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ---------- public API ----------

/**
 * Decodes a serialized Solana transaction (Base64) and simulates it on Devnet.
 * Never signs or sends anything. Decoding alone does not prove a transaction is safe.
 */
export async function inspectTransaction(
  transactionBase64: string,
  options: InspectOptions = {},
): Promise<TransactionInspection> {
  if (typeof transactionBase64 !== "string") {
    return result({
      transactionType: TX_TYPE.INVALID,
      warnings: ["Input is not a string.", "Simulation skipped: transaction could not be decoded."],
    });
  }

  const bytes = decodeStrictBase64(transactionBase64);
  if (!bytes) {
    return result({
      transactionType: TX_TYPE.INVALID,
      warnings: ["Input is not valid Base64.", "Simulation skipped: transaction could not be decoded."],
    });
  }

  if (bytes.length > PACKET_DATA_SIZE) {
    return result({
      transactionType: TX_TYPE.INVALID,
      warnings: [
        `Transaction is ${bytes.length} bytes, above the Solana limit of ${PACKET_DATA_SIZE} bytes.`,
        "Simulation skipped: transaction could not be decoded.",
      ],
    });
  }

  let tx: VersionedTransaction;
  try {
    tx = VersionedTransaction.deserialize(bytes);
  } catch (e) {
    return result({
      transactionType: TX_TYPE.INVALID,
      warnings: [
        `Could not deserialize as a Solana transaction: ${errorMessage(e)}`,
        "Simulation skipped: transaction could not be decoded.",
      ],
    });
  }

  let analysis: Analysis;
  try {
    analysis = analyze(tx);
  } catch (e) {
    analysis = unsupported([], [`Transaction could not be inspected: ${errorMessage(e)}`]);
  }

  const client = options.connection ?? getDevnetConnection();
  const simulation = await simulate(tx, client, options.simulationTimeoutMs ?? DEFAULT_SIMULATION_TIMEOUT_MS);

  return { ...analysis, simulation };
}
