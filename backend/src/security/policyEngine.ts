import { solToLamports } from './intentVerifier';
import { IntentVerificationResult, PolicyConfig, PolicyEvaluation, TransactionInspection } from './types';

const SYSTEM_PROGRAM = '11111111111111111111111111111111';
const COMPUTE_BUDGET_PROGRAM = 'ComputeBudget111111111111111111111111111111';
const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

/** Programs approved by default. Token is included so token transfers are REVIEWed, not hard-blocked. */
export const DEFAULT_APPROVED_PROGRAMS = [SYSTEM_PROGRAM, COMPUTE_BUDGET_PROGRAM, MEMO_PROGRAM, TOKEN_PROGRAM];

const csv = (v?: string) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/** Build the policy from environment variables. Throws a clear error on bad configuration. */
export function loadPolicyConfig(env: NodeJS.ProcessEnv = process.env): PolicyConfig {
  const raw = env.MAX_SOL_PER_TX;
  const maxTransferSol = raw === undefined || raw.trim() === '' ? 1 : Number(raw);
  const maxTransferLamports = solToLamports(maxTransferSol);
  if (maxTransferLamports === null || maxTransferLamports <= 0) {
    throw new Error(`MAX_SOL_PER_TX must be a positive number with at most 9 decimals (got "${raw}")`);
  }
  return {
    maxTransferSol,
    maxTransferLamports,
    approvedPrograms: [...DEFAULT_APPROVED_PROGRAMS, ...csv(env.EXTRA_APPROVED_PROGRAMS)],
    approvedRecipients: csv(env.APPROVED_RECIPIENTS),
  };
}

interface Finding {
  severity: 'BLOCK' | 'REVIEW';
  message: string;
}

/** Required inspection fields; unsupported types legitimately have null recipient/amount. */
function missingFields(i: Partial<TransactionInspection>): string[] {
  const missing: string[] = [];
  if (i.transactionType === 'SOL_TRANSFER') {
    for (const f of ['sender', 'recipient', 'asset', 'amountSol'] as const) {
      if (i[f] === null || i[f] === undefined) missing.push(f);
    }
  }
  if (!i.simulation || typeof i.simulation !== 'object') missing.push('simulation');
  if (!Array.isArray(i.programIds)) missing.push('programIds');
  return missing;
}

/**
 * Final, deterministic decision. No AI output is consulted.
 *  BLOCK  - definite mismatch, hard policy violation, or simulation reports failure
 *  REVIEW - unsupported, missing/unknown information, ambiguous intent, simulation not completed
 *  ALLOW  - supported + intent matches + all checks pass + simulation attempted and succeeded
 * Precedence: BLOCK > REVIEW > ALLOW.
 */
export function evaluatePolicy(
  inspection: Partial<TransactionInspection>,
  intent: IntentVerificationResult,
  config: PolicyConfig,
): PolicyEvaluation {
  const findings: Finding[] = [];
  const block = (message: string) => findings.push({ severity: 'BLOCK', message });
  const review = (message: string) => findings.push({ severity: 'REVIEW', message });

  const type = inspection.transactionType ?? 'UNKNOWN';
  const programIds = Array.isArray(inspection.programIds) ? inspection.programIds : [];
  const sim = inspection.simulation;

  // Policy: unsupported transaction types require review
  if (inspection.supported !== true) review(`Transaction type ${type} is not supported for automatic approval`);

  // Policy: required information must be present
  const missing = missingFields(inspection);
  if (missing.length) review(`Required inspection data is missing: ${missing.join(', ')}`);

  // Policy: only approved programs
  for (const id of programIds) {
    if (!config.approvedPrograms.includes(id)) block(`Program ${id} is not approved`);
  }

  // Policy: optional recipient allowlist
  if (config.approvedRecipients.length > 0 && inspection.recipient && !config.approvedRecipients.includes(inspection.recipient)) {
    block('Recipient is not on the approved recipient list');
  }

  // Policy: maximum transfer (exact lamport comparison)
  const lamports = solToLamports(inspection.amountSol);
  if (lamports !== null && lamports > config.maxTransferLamports) {
    block(`Transfer amount ${inspection.amountSol} SOL exceeds the maximum allowed ${config.maxTransferSol} SOL`);
  }

  // Intent: definite mismatch blocks, uncertainty needs review
  intent.mismatches.forEach(block);
  intent.uncertainties.forEach(review);

  // Policy: simulation must succeed
  if (sim?.success === false) block(`Simulation failed: ${sim.error ?? 'unknown error'}`);
  else if (!sim?.attempted) review('Simulation was not attempted');
  else if (sim.success !== true) review('Simulation could not be completed or its status is unknown');

  const blocks = findings.filter((f) => f.severity === 'BLOCK');
  const reviews = findings.filter((f) => f.severity === 'REVIEW');

  if (blocks.length) return { decision: 'BLOCK', reasons: [...new Set([...blocks, ...reviews].map((f) => f.message))] };
  if (reviews.length) return { decision: 'REVIEW', reasons: [...new Set(reviews.map((f) => f.message))] };

  // Belt and braces: ALLOW must satisfy every positive condition explicitly.
  const allowed =
    inspection.supported === true &&
    type === 'SOL_TRANSFER' &&
    intent.status === 'MATCH' &&
    sim?.attempted === true &&
    sim.success === true;
  if (!allowed) return { decision: 'REVIEW', reasons: ['Internal consistency check failed; manual review required'] };

  return { decision: 'ALLOW', reasons: ['Transaction matches the requested intent and passes all policy checks'] };
}