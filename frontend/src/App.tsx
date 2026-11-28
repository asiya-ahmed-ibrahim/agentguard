import { useEffect, useState } from 'react';
import { Bell, ChevronDown, Command, ShieldCheck } from 'lucide-react';
import type { EvaluateRequest, EvaluateResponse } from '../../shared/contracts';
import { ActivityPage } from './components/ActivityPage';
import { InspectorPage } from './components/InspectorPage';
import { IntentPage } from './components/IntentPage';
import { OverviewPage } from './components/OverviewPage';
import { PoliciesPage } from './components/PoliciesPage';
import { SettingsPage } from './components/SettingsPage';
import { Sidebar, type PageKey } from './components/Sidebar';
import './App.css';

type HealthResponse = {
  status?: string;
  service?: string;
  network?: string;
};

const pageTitles: Record<PageKey, { title: string; subtitle: string }> = {
  overview: {
    title: 'Security overview',
    subtitle: 'Monitor transaction evaluations across your agent workflow.',
  },
  inspector: {
    title: 'Transaction inspector',
    subtitle: 'Compare a proposed Devnet transaction with the user’s request.',
  },
  intent: {
    title: 'Intent verification',
    subtitle: 'Review requested details against what the transaction actually does.',
  },
  policies: {
    title: 'Security policies',
    subtitle: 'Understand the deterministic checks applied before approval.',
  },
  activity: {
    title: 'Evaluation activity',
    subtitle: 'Review saved transaction decisions from the backend.',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Check your backend connection and local environment.',
  },
};

export default function App() {
  const [activePage, setActivePage] = useState<PageKey>('overview');
  const [lastRequest, setLastRequest] = useState<EvaluateRequest | null>(null);
  const [lastResult, setLastResult] = useState<EvaluateResponse | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    fetch('/api/health', { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error('Health request failed');
        }
        return response.json() as Promise<HealthResponse>;
      })
      .then((data) => setHealth(data))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setHealthError(true);
          console.error(error);
        }
      });

    return () => controller.abort();
  }, []);

  const page = pageTitles[activePage];
  const backendStatus = healthError
    ? 'Backend: unavailable'
    : health
      ? `Backend: ${health.status ?? 'connected'}`
      : 'Backend: checking...';

  return (
    <div className="app-shell">
      <Sidebar activePage={activePage} onNavigate={setActivePage} />
      <div className="main-column">
        <header className="topbar">
          <div className="breadcrumb">
            <span>AgentGuard</span>
            <span className="crumb-slash">/</span>
            <b>{page.title}</b>
          </div>
          <div className="topbar-actions">
            <div className="environment-pill">
              <span className="live-dot" /> DEVNET
            </div>
            <button className="icon-button" aria-label="Notifications">
              <Bell size={18} />
              <i />
            </button>
            <div className="user-menu">
              <span className="user-avatar"><Command size={15} /></span>
              <span>Local workspace</span>
              <ChevronDown size={15} />
            </div>
          </div>
        </header>

        <main className="page-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                <ShieldCheck size={14} /> AGENT SECURITY CONSOLE
              </div>
              <h1>{page.title}</h1>
              <p>{page.subtitle}</p>
            </div>
            <div className="page-heading-meta">
              <span>{backendStatus}</span>
              <span className="secure-mark">
                <span className="live-dot" /> DEVNET ONLY
              </span>
            </div>
          </div>

          {activePage === 'overview' && (
            <OverviewPage onNavigate={setActivePage} lastResult={lastResult} />
          )}
          {activePage === 'inspector' && (
            <InspectorPage
              onResult={(request, result) => {
                setLastRequest(request);
                setLastResult(result);
              }}
            />
          )}
          {activePage === 'intent' && (
            <IntentPage
              request={lastRequest}
              result={lastResult}
              onInspect={() => setActivePage('inspector')}
            />
          )}
          {activePage === 'policies' && <PoliciesPage />}
          {activePage === 'activity' && <ActivityPage />}
          {activePage === 'settings' && <SettingsPage />}
        </main>

        <footer className="app-footer">
          <span>AgentGuard MVP</span>
          <span>Native SOL transfers · Solana Devnet</span>
          <span>Never sign unless the backend returns ALLOW</span>
        </footer>
      </div>
    </div>
  );
}