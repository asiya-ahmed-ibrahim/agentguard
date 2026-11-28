import 'dotenv/config';
import process from 'node:process';
import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js';

async function main() {
  const senderText = process.env.TEST_SENDER_ADDRESS;
  const recipientText = process.env.TEST_RECIPIENT_ADDRESS;

  if (!senderText || !recipientText) {
    throw new Error('Set TEST_SENDER_ADDRESS and TEST_RECIPIENT_ADDRESS first.');
  }

  const sender = new PublicKey(senderText);
  const recipient = new PublicKey(recipientText);
  const amountSol = 0.1;

  const connection = new Connection(
    process.env.SOLANA_RPC_URL ?? 'https://api.devnet.solana.com',
    'confirmed',
  );

  const { blockhash } = await connection.getLatestBlockhash('confirmed');

  const message = new TransactionMessage({
    payerKey: sender,
    recentBlockhash: blockhash,
    instructions: [
      SystemProgram.transfer({
        fromPubkey: sender,
        toPubkey: recipient,
        lamports: Math.round(amountSol * LAMPORTS_PER_SOL),
      }),
    ],
  }).compileToV0Message();

  const transaction = new VersionedTransaction(message);

  console.log(`Amount: ${amountSol} SOL`);
  console.log(`Recipient: ${recipient.toBase58()}`);
  console.log(`Base64: ${Buffer.from(transaction.serialize()).toString('base64')}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});