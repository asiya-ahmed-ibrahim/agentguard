/**
 * Live Devnet check. Uses PUBLIC keys only. Builds an UNSIGNED transfer, then inspects it.
 * Nothing is signed. Nothing is sent. No private key is needed or accepted.
 *
 * Usage (from backend/):
 *   npx tsx src/solana/devnetDemo.ts <SENDER_PUBLIC_KEY> <RECIPIENT_PUBLIC_KEY> <AMOUNT_SOL>
 */
import { PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { getDevnetConnection } from "./connection";
import { inspectTransaction } from "./inspectTransaction";

async function main(): Promise<void> {
  const [senderArg, recipientArg, amountArg] = process.argv.slice(2);
  if (!senderArg || !recipientArg || !amountArg) {
    console.error("Usage: npx tsx src/solana/devnetDemo.ts <SENDER_PUBLIC_KEY> <RECIPIENT_PUBLIC_KEY> <AMOUNT_SOL>");
    process.exit(1);
  }

  const sender = new PublicKey(senderArg);
  const recipient = new PublicKey(recipientArg);
  const amountSol = Number(amountArg);
  if (!Number.isFinite(amountSol) || amountSol < 0) {
    console.error("AMOUNT_SOL must be a non-negative number.");
    process.exit(1);
  }
  const lamports = Math.round(amountSol * 1_000_000_000);

  const connection = getDevnetConnection();
  const { blockhash } = await connection.getLatestBlockhash();

  const tx = new Transaction({ feePayer: sender, recentBlockhash: blockhash }).add(
    SystemProgram.transfer({ fromPubkey: sender, toPubkey: recipient, lamports }),
  );
  const bytes = await tx.serialize({ requireAllSignatures: false, verifySignatures: false });
  const transactionBase64 = Buffer.from(bytes).toString("base64");

  console.log("Unsigned transaction (Base64):\n" + transactionBase64 + "\n");
  console.log("Inspection result:");
  console.log(JSON.stringify(await inspectTransaction(transactionBase64), null, 2));
}

main().catch((e) => {
  console.error("Demo failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
