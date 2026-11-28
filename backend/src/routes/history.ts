import { Router } from 'express';
import { getEvaluations } from '../repositories/evaluationHistoryRepository';

export function createHistoryRouter(): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const evaluations = await getEvaluations();
      res.json(evaluations);
    } catch (error) {
      next(error);
    }
  });

  return router;
}