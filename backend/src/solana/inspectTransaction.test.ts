import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import type { Blockhash } from "@solana/web3.js";
import { inspectTransaction } from "./inspectTransaction";
import type { SimulationClient } from "./inspectTransaction";

// ---------------------------------------------------------------------------
// Test helpers. Only PUBLIC keys are used. Nothing here signs or sends anything.
// ---------------------------------------------------------------------------

const BLOCKHASH = "11111111111111111111111111111111" as Blockhash; // dummy blockhash (unsigned test txs)
const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

async function newPublicKey(): Promise<PublicKey> {
  return (await Keypair.generate()).publicKey;
}

async function legacyBase64(instructions: TransactionInstruction[], feePayer: PublicKey): Promise<string> {
  const tx = new Transaction({ feePayer, recentBlockhash: BLOCKHASH }).add(...instructions);
  const bytes = await tx.serialize({ requireAllSignatures: false, verifySignatures: false });
  return Buffer.from(bytes).toString("base64");
}

function v0Base64(instructions: TransactionInstruction[], payer: PublicKey): string {
  const message = new TransactionMessage({
    payerKey: payer,
    recentBlockhash: BLOCKHASH,
    instructions,
  }).compileToV0Message();
  return Buffer.from(new VersionedTransaction(message).serialize()).toString("base64");
}

const SOL = 1_000_000_000;

// MOCKED simulation clients (no network).
function mockSimulation(value: { err: unknown; logs: string[] | null }) {
  const calls: unknown[] = [];
  const client = {
    async simulateTransaction(_tx: VersionedTransaction, config?: unknown) {
      calls.push(config);
      return { context: { slot: 1 }, value };
    },
  } as unknown as SimulationClient;
  return { client, calls };
}

function mockThrowing(message: string): SimulationClient {
  return {
    async simulateTransaction() {
      throw new Error(message);
    },
  } as unknown as SimulationClient;
}

function mockNeverCalled(): { client: SimulationClient; wasCalled: () => boolean } {
  let called = false;
  return {
    client: {
      async simulateTransaction() {
        called = true;
        throw new Error("should not be called");
      },
    } as unknown as SimulationClient,
    wasCalled: () => called,
  };
}

// ---------------------------------------------------------------------------

describe("1. valid native SOL transfer", () => {
  it("decodes a legacy transfer [simulation MOCKED]", async () => {
    const from = await newPublicKey();
    const to = await newPublicKey();
    const b64 = await legacyBase64(
      [SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: 0.1 * SOL })],
      from,
    );
    const { client, calls } = mockSimulation({ err: null, logs: ["Program 1111 invoke [1]", "Program 1111 success"] });

    const r = await inspectTransaction(b64, { connection: client });

    assert.equal(r.supported, true);
    assert.equal(r.transactionType, "SOL_TRANSFER");
    assert.equal(r.sender, from.toBase58());
    assert.equal(r.recipient, to.toBase58());
    assert.equal(r.asset, "SOL");
    assert.equal(r.amountSol, 0.1);
    assert.deepEqual(r.programIds, ["11111111111111111111111111111111"]);
    assert.deepEqual(r.warnings, []);
    assert.equal(r.simulation.attempted, true);
    assert.equal(r.simulation.success, true);
    assert.equal(r.simulation.error, null);
    assert.equal(r.simulation.logs.length, 2);
    // unsigned txs must be simulated without signature verification
    assert.deepEqual(calls[0], { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" });
  });

  it("decodes a v0 transfer [simulation MOCKED]", async () => {
    const from = await newPublicKey();
    const to = await newPublicKey();
    const b64 = v0Base64([SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: 2_500_000_000 })], from);
    const { client } = mockSimulation({ err: null, logs: [] });

    const r = await inspectTransaction(b64, { connection: client });

    assert.equal(r.supported, true);
    assert.equal(r.sender, from.toBase58());
    assert.equal(r.recipient, to.toBase58());
    assert.equal(r.amountSol, 2.5);
  });
});

describe("2. different recipient than expected", () => {
  it("reports the ACTUAL recipient so the backend can detect the mismatch [simulation MOCKED]", async () => {
    const from = await newPublicKey();
    const expected = await newPublicKey();
    const attacker = await newPublicKey();
    const b64 = await legacyBase64(
      [SystemProgram.transfer({ fromPubkey: from, toPubkey: attacker, lamports: 0.1 * SOL })],
      from,
    );
    const { client } = mockSimulation({ err: null, logs: [] });

    const r = await inspectTransaction(b64, { connection: client });

    assert.equal(r.recipient, attacker.toBase58());
    assert.notEqual(r.recipient, expected.toBase58());
    assert.equal(r.amountSol, 0.1);
  });
});

describe("3. different amount than expected", () => {
  it("reports the ACTUAL amount [simulation MOCKED]", async () => {
    const from = await newPublicKey();
    const to = await newPublicKey();
    const b64 = await legacyBase64(
      [SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: 5 * SOL })],
      from,
    );
    const { client } = mockSimulation({ err: null, logs: [] });

    const r = await inspectTransaction(b64, { connection: client });

    assert.equal(r.amountSol, 5);
    assert.notEqual(r.amountSol, 0.1);
  });

  it("keeps lamport-level precision (1 lamport)", async () => {
    const from = await newPublicKey();
    const to = await newPublicKey();
    const b64 = await legacyBase64([SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: 1 })], from);
    const r = await inspectTransaction(b64, { connection: mockSimulation({ err: null, logs: [] }).client });
    assert.equal(r.amountSol, 0.000000001);
  });
});

describe("4. unsupported instructions", () => {
  it("unknown program (Memo) is unsupported and reveals no transfer details", async () => {
    const payer = await newPublicKey();
    const memo = new TransactionInstruction({
      programId: MEMO_PROGRAM,
      keys: [],
      data: Buffer.from("hello"),
    });
    const b64 = await legacyBase64([memo], payer);
    const { client } = mockSimulation({ err: null, logs: [] });

    const r = await inspectTransaction(b64, { connection: client });

    assert.equal(r.supported, false);
    assert.equal(r.transactionType, "UNSUPPORTED");
    assert.equal(r.sender, null);
    assert.equal(r.recipient, null);
    assert.equal(r.amountSol, null);
    assert.equal(r.asset, null);
    assert.deepEqual(r.programIds, [MEMO_PROGRAM.toBase58()]);
    assert.ok(r.warnings.some((w) => w.includes("not supported")));
  });

  it("other System Program instruction (createAccount) is unsupported", async () => {
    const payer = await newPublicKey();
    const newAcc = await newPublicKey();
    const b64 = await legacyBase64(
      [SystemProgram.createAccount({ fromPubkey: payer, newAccountPubkey: newAcc, lamports: 1000, space: 0, programId: SystemProgram.programId })],
      payer,
    );
    const r = await inspectTransaction(b64, { connection: mockSimulation({ err: null, logs: [] }).client });

    assert.equal(r.supported, false);
    assert.equal(r.transactionType, "UNSUPPORTED");
    assert.equal(r.amountSol, null);
    assert.ok(r.warnings.some((w) => w.includes("Create")));
  });

  it("multiple instructions (transfer + memo) are unsupported", async () => {
    const from = await newPublicKey();
    const to = await newPublicKey();
    const b64 = await legacyBase64(
      [
        SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: SOL }),
        new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [], data: Buffer.from("x") }),
      ],
      from,
    );
    const r = await inspectTransaction(b64, { connection: mockSimulation({ err: null, logs: [] }).client });

    assert.equal(r.supported, false);
    assert.equal(r.recipient, null);
    assert.equal(r.amountSol, null);
    assert.equal(r.programIds.length, 2);
    assert.ok(r.warnings.some((w) => w.includes("2 instructions")));
  });
});

describe("5. invalid input", () => {
  const cases: Array<[string, string]> = [
    ["not base64 at all", "this is not base64!!!"],
    ["empty string", ""],
    ["whitespace only", "   "],
    ["bad padding / length", "abc"],
    ["url-safe alphabet", "ab-_"],
  ];
  for (const [name, input] of cases) {
    it(`rejects: ${name}`, async () => {
      const { client, wasCalled } = mockNeverCalled();
      const r = await inspectTransaction(input, { connection: client });
      assert.equal(r.supported, false);
      assert.equal(r.transactionType, "INVALID");
      assert.equal(r.sender, null);
      assert.equal(r.recipient, null);
      assert.equal(r.amountSol, null);
      assert.equal(r.simulation.attempted, false);
      assert.equal(r.simulation.success, null);
      assert.ok(r.warnings.length > 0);
      assert.equal(wasCalled(), false);
    });
  }

  it("rejects valid Base64 that is not a Solana transaction", async () => {
    const { client, wasCalled } = mockNeverCalled();
    const r = await inspectTransaction(Buffer.from("hello world, not a transaction").toString("base64"), { connection: client });
    assert.equal(r.transactionType, "INVALID");
    assert.equal(r.simulation.attempted, false);
    assert.equal(wasCalled(), false);
  });

  it("rejects non-string input", async () => {
    const r = await inspectTransaction(undefined as unknown as string);
    assert.equal(r.transactionType, "INVALID");
    assert.equal(r.simulation.attempted, false);
  });

  it("rejects transactions above the Solana size limit", async () => {
    const r = await inspectTransaction(Buffer.alloc(2000, 1).toString("base64"), { connection: mockNeverCalled().client });
    assert.equal(r.transactionType, "INVALID");
    assert.ok(r.warnings.some((w) => w.includes("1232")));
  });
});

describe("6. transaction that cannot be simulated", () => {
  it("RPC/network failure -> attempted true, success null (NOT success) [MOCKED]", async () => {
    const from = await newPublicKey();
    const to = await newPublicKey();
    const b64 = await legacyBase64([SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: SOL })], from);

    const r = await inspectTransaction(b64, { connection: mockThrowing("fetch failed") });

    assert.equal(r.supported, true); // decoding still worked
    assert.equal(r.recipient, to.toBase58());
    assert.equal(r.simulation.attempted, true);
    assert.equal(r.simulation.success, null);
    assert.ok(r.simulation.error?.includes("fetch failed"));
    assert.deepEqual(r.simulation.logs, []);
  });

  it("timeout -> success null [MOCKED]", async () => {
    const from = await newPublicKey();
    const to = await newPublicKey();
    const b64 = await legacyBase64([SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: SOL })], from);
    const hanging = { simulateTransaction: () => new Promise(() => {}) } as unknown as SimulationClient;

    const r = await inspectTransaction(b64, { connection: hanging, simulationTimeoutMs: 50 });

    assert.equal(r.simulation.success, null);
    assert.ok(r.simulation.error?.includes("timed out"));
  });

  it("undecodable input -> simulation not attempted", async () => {
    const r = await inspectTransaction("not base64!!!", { connection: mockNeverCalled().client });
    assert.equal(r.simulation.attempted, false);
    assert.equal(r.simulation.success, null);
  });
});

describe("7. simulation returns an error", () => {
  it("InstructionError -> success false, error + logs preserved [MOCKED]", async () => {
    const from = await newPublicKey();
    const to = await newPublicKey();
    const b64 = await legacyBase64([SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: SOL })], from);
    const { client } = mockSimulation({
      err: { InstructionError: [0, { Custom: 1 }] },
      logs: ["Program 1111 invoke [1]", "Transfer: insufficient lamports", "Program 1111 failed"],
    });

    const r = await inspectTransaction(b64, { connection: client });

    assert.equal(r.simulation.attempted, true);
    assert.equal(r.simulation.success, false);
    assert.ok(r.simulation.error?.includes("InstructionError"));
    assert.equal(r.simulation.logs.length, 3);
    assert.equal(r.supported, true); // decoding result is independent of simulation result
  });

  it("string error (AccountNotFound) and bigint inside the error do not crash [MOCKED]", async () => {
    const from = await newPublicKey();
    const to = await newPublicKey();
    const b64 = await legacyBase64([SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: SOL })], from);

    const a = await inspectTransaction(b64, { connection: mockSimulation({ err: "AccountNotFound", logs: null }).client });
    assert.equal(a.simulation.success, false);
    assert.equal(a.simulation.error, '"AccountNotFound"');
    assert.deepEqual(a.simulation.logs, []);

    const b = await inspectTransaction(b64, {
      connection: mockSimulation({ err: { InstructionError: [0, { Custom: 9n }] }, logs: [] }).client,
    });
    assert.equal(b.simulation.success, false);
    assert.ok(b.simulation.error?.includes("9"));
  });
});

describe("extra safety checks", () => {
  it("warns when the fee payer is not the sender [MOCKED]", async () => {
    const from = await newPublicKey();
    const to = await newPublicKey();
    const payer = await newPublicKey();
    const b64 = await legacyBase64([SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: SOL })], payer);
    const r = await inspectTransaction(b64, { connection: mockSimulation({ err: null, logs: [] }).client });
    assert.equal(r.supported, true);
    assert.ok(r.warnings.some((w) => w.includes("Fee payer")));
  });

  it("warns on a zero-amount transfer [MOCKED]", async () => {
    const from = await newPublicKey();
    const to = await newPublicKey();
    const b64 = await legacyBase64([SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: 0 })], from);
    const r = await inspectTransaction(b64, { connection: mockSimulation({ err: null, logs: [] }).client });
    assert.ok(r.warnings.some((w) => w.includes("0")));
  });

  it("never mutates or signs: unsigned input stays simulate-only [MOCKED]", async () => {
    const from = await newPublicKey();
    const to = await newPublicKey();
    const b64 = await legacyBase64([SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: SOL })], from);
    const { client, calls } = mockSimulation({ err: null, logs: [] });
    await inspectTransaction(b64, { connection: client });
    assert.equal(calls.length, 1);
  });
});
