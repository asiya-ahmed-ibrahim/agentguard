# AgentGuard backend

Trust before execution: checks whether an AI agent's proposed Solana transaction matches the user's intent and returns **ALLOW / REVIEW / BLOCK**.

```
shared/contracts.ts                       agreed types (TransactionInspection, request/response)
backend/src/server.ts                     Express, CORS, GET /api/health, error handling
backend/src/routes/evaluate.ts            POST /api/evaluate
backend/src/controllers/evaluateController.ts   validate -> inspect -> verify intent -> policy
backend/src/solana/inspectTransaction.ts  inspectTransaction(transactionBase64) + Devnet simulation
backend/src/security/intentVerifier.ts    user instruction vs. decoded transaction
backend/src/security/policyEngine.ts      deterministic final decision
```

## Run
```bash
cd backend
cp .env.example .env     # set APPROVED_RECIPIENTS
npm install
npm run dev              # http://localhost:4000
npm test
```

## POST /api/evaluate
```json
{ "userIntent": "Send 0.1 SOL to <address>", "transactionBase64": "<base64 serialized tx>" }
```
200 -> `{ decision, reasons, requiresHumanReview, intent, inspection, evaluatedAt }`.
400 -> `{ error: { code, message, details? } }` for invalid requests or undeserializable transactions.

## Decision rules (no AI in the loop)
Any BLOCK finding -> BLOCK, else any REVIEW finding -> REVIEW, else ALLOW.
- **BLOCK**: unapproved program or recipient, amount over limit, intent mismatch, failed simulation
- **REVIEW**: unsupported/complex transaction, unclear intent, RPC unavailable, amount above review threshold
