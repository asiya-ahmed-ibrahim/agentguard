# Solana inspection module

Decodes a serialized Solana transaction (Base64) and simulates it on **Devnet**.
It never signs, never sends, never touches Mainnet, and never handles private keys.
Decoding and a successful simulation do **not** prove a transaction is safe; the backend
security engine makes the ALLOW / REVIEW / BLOCK decision.

## Files

| File | Purpose |
| --- | --- |
| `types.ts` | Shared `TransactionInspection` interface |
| `connection.ts` | Devnet-only RPC connection (URL is hardcoded) |
| `inspectTransaction.ts` | Validation, decoding, SOL transfer extraction, simulation |
| `index.ts` | Public exports |
| `inspectTransaction.test.ts` | Tests (simulation cases are labeled MOCKED) |
| `devnetDemo.ts` | Live Devnet check using public keys only |

## Use from the backend

```ts
import { inspectTransaction } from "./solana";

const inspection = await inspectTransaction(transactionBase64);
```

Run the backend with `npx tsx` (TypeScript is a devDependency).

## Output

```ts
interface TransactionInspection {
  supported: boolean;
  transactionType: string; // "SOL_TRANSFER" | "UNSUPPORTED" | "INVALID"
  sender: string | null;
  recipient: string | null;
  asset: string | null;
  amountSol: number | null;
  programIds: string[];
  simulation: { attempted: boolean; success: boolean | null; error: string | null; logs: string[] };
  warnings: string[];
}
```

### Simulation result

| `simulation.success` | Meaning | Suggested decision |
| --- | --- | --- |
| `true` | Devnet RPC ran it with no error | ALLOW possible (if everything else passes) |
| `false` | Devnet RPC returned an error | BLOCK |
| `null` | Not attempted, or RPC gave no answer (network, timeout) | REVIEW |

`transactionType: "INVALID"` means bad Base64 or undecodable bytes (suggest REVIEW).
`supported: false` means the transaction was not recognized (suggest REVIEW).
Unsupported and invalid results never contain a sender, recipient or amount.

### Notes for the backend

- **Compare amounts in lamports**, not floats: `Math.round(sol * 1e9)` on both sides.
- Only **one native SOL transfer** (System Program) is supported. Anything else, including
  multiple instructions or priority-fee instructions, is `UNSUPPORTED`.
- Simulation runs with signature checks off and a replaced blockhash, so unsigned
  transactions can be simulated. A success therefore does not prove the original
  blockhash or signatures are valid.
- Transactions that load accounts from address lookup tables are reported as unsupported.

## Install and test

From `backend/`:

```bash
npm install
npm run typecheck
npm test
```

## Test on Devnet

Use public addresses only. Fund the sender at https://faucet.solana.com (Devnet).

```bash
npx tsx src/solana/devnetDemo.ts <SENDER_ADDRESS> <RECIPIENT_ADDRESS> 0.1
```

- Funded sender: expect `simulation.success: true`.
- Sender with no SOL: expect `simulation.success: false` (account not found).
