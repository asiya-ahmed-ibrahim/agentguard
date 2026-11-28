/**
 * Shared contracts between backend and frontend.
 * Changing anything here must be agreed with the whole team first.
 */

export type Decision = 'ALLOW' | 'REVIEW' | 'BLOCK';
export type IntentStatus = 'MATCH' | 'MISMATCH' | 'UNCERTAIN';

/** Agreed output of inspectTransaction(transactionBase64) - owned by the Solana teammate. */
export interface TransactionInspection {
  supported: boolean;
  transactionType: string; // SOL_TRANSFER | SPL_TOKEN_TRANSFER | SWAP | COMPLEX | UNKNOWN
  sender: string | null;
  recipient: string | null;
  asset: string | null;
  amountSol: number | null;
  programIds: string[];
  simulation: {
    attempted: boolean;
    success: boolean | null;
    error: string | null;
    logs: string[];
  };
  warnings: string[];
}

/** What the user asked the agent to do (MVP: native SOL transfer only). */
export interface UserIntent {
  action: 'TRANSFER';
  asset: 'SOL';
  amountSol: number;
  recipient: string;
}

/** POST /api/evaluate request body. */
export interface EvaluateRequest {
  userIntent: UserIntent;
  transactionBase64: string;
}

/** POST /api/evaluate 200 response body. An agent must refuse to sign unless decision === 'ALLOW'. */
export interface EvaluateResponse {
  decision: Decision;
  intentMatch: boolean; // true only when intentStatus === 'MATCH'
  intentStatus: IntentStatus;
  requiresHumanReview: boolean;
  reasons: string[];
  inspection: TransactionInspection;
  evaluatedAt: string;
}

/** Returned with HTTP 400 / 404 / 500 / 502. */
export interface ApiErrorResponse {
  error: { code: string; message: string; details?: unknown };
}
