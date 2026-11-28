import 'dotenv/config'; // Keep first so environment variables load before other modules
import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import type { ApiErrorResponse } from '../../shared/contracts';
import type { EvaluateDeps } from './controllers/evaluateController';
import { createEvaluateRouter } from './routes/evaluate';
import { createHistoryRouter } from './routes/history';

const DEFAULT_RPC = 'https://api.devnet.solana.com';

/** AgentGuard MVP is Devnet only. Refuse to start against a Mainnet RPC. */
export function assertNotMainnet(rpcUrl: string): void {
  if (/mainnet/i.test(rpcUrl)) {
    throw new Error(
      `Refusing to use Mainnet RPC (${rpcUrl}). AgentGuard MVP is Devnet only.`,
    );
  }
}

export function createApp(deps: Partial<EvaluateDeps> = {}) {
  const rpcUrl = process.env.SOLANA_RPC_URL ?? DEFAULT_RPC;
  assertNotMainnet(rpcUrl);

  const app = express();
  const origins = (
    process.env.CORS_ORIGIN ??
    'http://localhost:5173,http://127.0.0.1:5173'
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(cors({ origin: origins }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'agentguard-backend',
      network: rpcUrl,
      uptimeSeconds: Math.round(process.uptime()),
    });
  });

  app.use('/api/evaluate', createEvaluateRouter(deps));
  app.use('/api/history', createHistoryRouter());

  // Keep the 404 handler after all routes.
  app.use((req: Request, res: Response) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: `No route for ${req.method} ${req.path}`,
      },
    } satisfies ApiErrorResponse);
  });

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (
      err &&
      typeof err === 'object' &&
      (err as { type?: string }).type === 'entity.parse.failed'
    ) {
      res.status(400).json({
        error: {
          code: 'INVALID_JSON',
          message: 'Request body is not valid JSON',
        },
      } satisfies ApiErrorResponse);
      return;
    }

    console.error('[error]', err);
    res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    } satisfies ApiErrorResponse);
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT ?? 4000);
  createApp().listen(port, () => {
    console.log(`AgentGuard backend listening on :${port} (Devnet only)`);
  });
}