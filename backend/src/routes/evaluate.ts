import { Router } from 'express';
import { createEvaluateController, EvaluateDeps } from '../controllers/evaluateController';

/** Mounted at /api/evaluate -> POST /api/evaluate */
export function createEvaluateRouter(deps: Partial<EvaluateDeps> = {}): Router {
  const router = Router();
  router.post('/', createEvaluateController(deps));
  return router;
}