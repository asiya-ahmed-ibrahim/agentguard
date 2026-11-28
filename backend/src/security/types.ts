import type { Decision, IntentStatus, TransactionInspection, UserIntent } from '../../../shared/contracts';

export type { Decision, IntentStatus, TransactionInspection, UserIntent };

export const LAMPORTS_PER_SOL = 1_000_000_000;

/** Result of comparing the user's intent with the inspected transaction. */
export interface IntentVerificationResult {
  status: IntentStatus;
  /** Definite differences (-> BLOCK) */
  mismatches: string[];
  /** Things we could not confirm (-> REVIEW) */
  uncertainties: string[];
}

/** Configurable security policy. Build it with loadPolicyConfig(). */
export interface PolicyConfig {
  maxTransferSol: number;
  maxTransferLamports: number;
  approvedPrograms: string[];
  /** Optional allowlist. Empty array = no allowlist enforced. */
  approvedRecipients: string[];
}

export interface PolicyEvaluation {
  decision: Decision;
  reasons: string[];
}