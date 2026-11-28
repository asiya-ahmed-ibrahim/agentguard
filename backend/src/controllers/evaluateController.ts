import { PublicKey } from '@solana/web3.js';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import type { ApiErrorResponse, EvaluateResponse, TransactionInspection } from '../../../shared/contracts';
import { solToLamports, verifyIntent } from '../security/intentVerifier';
import { evaluatePolicy, loadPolicyConfig } from '../security/policyEngine';
import type { PolicyConfig } from '../security/types';
import { InvalidTransactionError, inspectTransaction } from '../solana/inspectTransaction';
import { saveEvaluation } from '../repositories/evaluationHistoryRepository';
import type { Json } from '../types/database.types';

export interface EvaluateDeps {
  inspect: (transactionBase64: string) => Promise<TransactionInspection>;
  policy: PolicyConfig;
}

const isSolanaAddress = (v: string) => {
  try {
    new PublicKey(v);
    return true;
  } catch {
    return false;
  }
};

const userIntentSchema = z
  .object({
    action: z.literal('TRANSFER', { errorMap: () => ({ message: 'Only action "TRANSFER" is supported' }) }),
    asset: z.literal('SOL', { errorMap: () => ({ message: 'Only asset "SOL" is supported' }) }),
    amountSol: z
      .number({ invalid_type_error: 'amountSol must be a number' })
      .finite()
      .positive()
      .refine((v) => (solToLamports(v) ?? 0) > 0, 'amountSol must be at least 1 lamport with at most 9 decimal places'),
    recipient: z.string().refine(isSolanaAddress, 'recipient must be a valid Solana address'),
  })
  .strict();

const bodySchema = z.object({
  userIntent: userIntentSchema,
  transactionBase64: z
    .string({ required_error: 'transactionBase64 is required' })
    .min(1, 'transactionBase64 is required')
    .max(8192, 'transactionBase64 is too long')
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'transactionBase64 must be base64'),
});

const sendError = (res: Response, status: number, code: string, message: string, details?: unknown) =>
  res.status(status).json({ error: { code, message, details } } satisfies ApiErrorResponse);

export function createEvaluateController(overrides: Partial<EvaluateDeps> = {}) {
  const inspect = overrides.inspect ?? inspectTransaction;
  const policy = overrides.policy ?? loadPolicyConfig();

  return async function evaluate(req: Request, res: Response, next: NextFunction): Promise<void> {
    // 1. Validate the incoming request
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Request validation failed',
        parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      );
      return;
    }
    const { userIntent, transactionBase64 } = parsed.data;

    try {
      // 2-3. Real inspection from the Solana module (never fabricated here)
      let inspection: TransactionInspection;
      try {
        inspection = await inspect(transactionBase64);
      } catch (e) {
        if (e instanceof InvalidTransactionError) {
          sendError(res, 400, 'INVALID_TRANSACTION', e.message);
          return;
        }
        console.error('[inspect]', e);
        sendError(res, 502, 'INSPECTION_FAILED', 'Transaction inspection failed; do not sign');
        return;
      }
      if (!inspection || typeof inspection !== 'object') {
        sendError(res, 502, 'INSPECTION_FAILED', 'Transaction inspection returned no result; do not sign');
        return;
      }

      // 4. Compare intent with the inspected transaction
      const intent = verifyIntent(userIntent, inspection);
      // 5-6. Policy engine makes the final deterministic decision
      const { decision, reasons } = evaluatePolicy(inspection, intent, policy);

      // 7. Structured response
      const body: EvaluateResponse = {
        decision,
        intentMatch: intent.status === 'MATCH',
        intentStatus: intent.status,
        requiresHumanReview: decision === 'REVIEW',
        reasons,
        inspection,
        evaluatedAt: new Date().toISOString(),
      };
      await saveEvaluation({
  decision: body.decision,
  intent_match: body.intentMatch,
  intent_status: body.intentStatus,
  user_intent: JSON.parse(JSON.stringify(userIntent)) as Json,
  transaction_inspection: JSON.parse(JSON.stringify(inspection)) as Json,
  reasons: body.reasons,
  simulation_attempted: inspection.simulation.attempted,
  simulation_success: inspection.simulation.success,
});

res.json(body);
      // res.json(body);
    } catch (e) {
      next(e);
    }
  };
}
