import { IntentVerificationResult, LAMPORTS_PER_SOL, TransactionInspection, UserIntent } from './types';

/** Transaction types we can positively identify as something other than a SOL transfer. */
const KNOWN_OTHER_TYPES = new Set(['SPL_TOKEN_TRANSFER', 'SWAP']);

/**
 * Convert SOL to integer lamports. Returns null for non-numbers, negatives, unsafe integers,
 * or values with more than 9 decimal places (which cannot be represented exactly).
 */
export function solToLamports(sol: unknown): number | null {
  if (typeof sol !== 'number' || !Number.isFinite(sol) || sol < 0) return null;
  const exact = sol * LAMPORTS_PER_SOL;
  const lamports = Math.round(exact);
  if (!Number.isSafeInteger(lamports)) return null;
  if (Math.abs(exact - lamports) > 1e-6 + lamports * 1e-12) return null;
  return lamports;
}

/**
 * Compare what the user asked for with what the transaction actually does.
 *  - A definite difference is a mismatch (-> BLOCK downstream).
 *  - Missing / unrecognised data is an uncertainty (-> REVIEW downstream).
 *  - MATCH is returned only when every field was present and equal.
 */
export function verifyIntent(
  intent: UserIntent,
  inspection: Partial<TransactionInspection> | null | undefined,
): IntentVerificationResult {
  const mismatches: string[] = [];
  const uncertainties: string[] = [];
  const done = (): IntentVerificationResult => ({
    status: mismatches.length ? 'MISMATCH' : uncertainties.length ? 'UNCERTAIN' : 'MATCH',
    mismatches,
    uncertainties,
  });

  // 1. Action / transaction type
  const type = inspection?.transactionType;
  if (typeof type !== 'string' || type === '') {
    uncertainties.push('Transaction type could not be determined');
    return done();
  }
  if (type !== 'SOL_TRANSFER') {
    if (KNOWN_OTHER_TYPES.has(type)) {
      mismatches.push(`Transaction type ${type} does not match requested SOL transfer`);
    } else {
      uncertainties.push(`Transaction type ${type} could not be compared with the requested SOL transfer`);
    }
    return done();
  }
  if (inspection?.supported !== true) {
    uncertainties.push('Transaction was not marked as supported by the inspector');
  }

  // 2. Asset
  if (inspection?.asset == null) uncertainties.push('Transaction asset is missing');
  else if (inspection.asset !== intent.asset) mismatches.push('Transaction asset does not match requested asset');

  // 3. Amount (exact integer lamports, never floating-point equality)
  const requested = solToLamports(intent.amountSol);
  const actual = solToLamports(inspection?.amountSol);
  if (requested === null) uncertainties.push('Requested amount is invalid');
  else if (actual === null) uncertainties.push('Transaction amount is missing or invalid');
  else if (requested !== actual) mismatches.push('Transaction amount does not match requested amount');

  // 4. Recipient (base58 addresses are case-sensitive)
  if (!inspection?.recipient) uncertainties.push('Transaction recipient is missing');
  else if (inspection.recipient !== intent.recipient) {
    mismatches.push('Transaction recipient does not match requested recipient');
  }

  return done();
}