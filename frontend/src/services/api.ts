import type { ApiErrorResponse, EvaluateRequest, EvaluateResponse } from '../../../shared/contracts';

const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3000').replace(/\/+$/, '');

export interface HealthResponse {
  status: string;
  service: string;
  network: string;
  uptimeSeconds: number;
}

export interface HistoryRecord {
  id: string;
  decision: EvaluateResponse['decision'];
  intent_match: boolean;
  intent_status: EvaluateResponse['intentStatus'];
  user_intent: EvaluateRequest['userIntent'];
  transaction_inspection: EvaluateResponse['inspection'];
  reasons: string[];
  simulation_attempted: boolean;
  simulation_success: boolean | null;
  created_at: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
  } catch {
    throw new Error(`Could not reach the AgentGuard backend at ${API_BASE_URL}. Check that it is running.`);
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const apiError = payload as ApiErrorResponse | null;
    throw new Error(apiError?.error?.message || `Backend request failed (${response.status})`);
  }
  return payload as T;
}

export function evaluateTransaction(body: EvaluateRequest): Promise<EvaluateResponse> {
  return request<EvaluateResponse>('/api/evaluate', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function getHistory(): Promise<HistoryRecord[]> {
  return request<HistoryRecord[]>('/api/history');
}

export function getHealth(): Promise<HealthResponse> {
  return request<HealthResponse>('/api/health');
}

export function getApiBaseUrl(): string {
  return API_BASE_URL;
}
