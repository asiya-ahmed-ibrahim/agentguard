import { useEffect, useState } from 'react';
import { Activity, ArrowRight, Ban, CheckCircle2, Clock3, ShieldAlert, ShieldCheck, TriangleAlert } from 'lucide-react';
import type { EvaluateResponse } from '../../../shared/contracts';
import { getHistory, type HistoryRecord } from '../services/api';
import type { PageKey } from './Sidebar';

interface Props { onNavigate: (page: PageKey) => void; lastResult: EvaluateResponse | null; }

export function OverviewPage({ onNavigate, lastResult }: Props) {
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');

  useEffect(() => {
    let active = true;
    getHistory().then((rows) => { if (active) { setHistory(rows); setState('ready'); } })
      .catch(() => { if (active) setState('unavailable'); });
    return () => { active = false; };
  }, [lastResult]);

  const tally = {
    ALLOW: history.filter((row) => row.decision === 'ALLOW').length,
    REVIEW: history.filter((row) => row.decision === 'REVIEW').length,
    BLOCK: history.filter((row) => row.decision === 'BLOCK').length,
  };
  const metrics = [
    { label: 'Allowed', value: state === 'ready' ? tally.ALLOW : '—', icon: CheckCircle2, tone: 'green', note: 'Matching, simulated transfers' },
    { label: 'Needs review', value: state === 'ready' ? tally.REVIEW : '—', icon: TriangleAlert, tone: 'amber', note: 'Unclear or unsupported requests' },
    { label: 'Blocked', value: state === 'ready' ? tally.BLOCK : '—', icon: Ban, tone: 'red', note: 'Mismatches or policy violations' },
    { label: 'Evaluations', value: state === 'ready' ? history.length : '—', icon: Activity, tone: 'blue', note: 'Saved backend decisions' },
  ];

  return <div className="page-stack">
    <section className="hero-panel">
      <div className="hero-copy"><span className="hero-kicker"><span className="live-dot" /> PRE-SIGN SECURITY LAYER</span><h2>Make every transaction<br />prove its intent.</h2><p>Inspect a proposed Solana transfer against the user’s request and your security policies before an agent signs.</p><button className="button button-primary" onClick={() => onNavigate('inspector')}>Inspect a transaction <ArrowRight size={16} /></button></div>
      <div className="hero-graphic" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="orbit-core"><ShieldCheck size={34}/></div><span className="orbit-node node-a"/><span className="orbit-node node-b"/><span className="orbit-node node-c"/></div>
      <div className="hero-foot"><span><ShieldCheck size={14}/> Intent match</span><span><Activity size={14}/> Simulation</span><span><LockKeyholeIcon/> Policy checks</span></div>
    </section>

    <section className="section-block">
      <div className="section-heading"><div><div className="eyebrow">LIVE SIGNALS</div><h2>Evaluation overview</h2></div><span className={`source-note ${state === 'ready' ? 'connected' : ''}`}>{state === 'loading' ? 'Loading history…' : state === 'ready' ? 'From backend history' : 'History endpoint not connected'}</span></div>
      <div className="metric-grid">{metrics.map(({ label, value, icon: Icon, tone, note }) => <article className="metric-card" key={label}><div className="metric-top"><span>{label}</span><span className={`metric-icon ${tone}`}><Icon size={17}/></span></div><strong className={`metric-value ${tone}`}>{value}</strong><small>{note}</small></article>)}</div>
    </section>

    <div className="overview-grid">
      <section className="panel recent-panel"><div className="panel-heading"><div><div className="eyebrow">LATEST SIGNALS</div><h2>Recent evaluations</h2></div><button className="text-button" onClick={() => onNavigate('activity')}>View activity <ArrowRight size={15}/></button></div>
        {lastResult && <div className="latest-result-strip"><span className={`decision-dot ${lastResult.decision.toLowerCase()}`}/><div><b>Latest evaluation returned {lastResult.decision}</b><span>{lastResult.reasons[0] ?? 'No additional reason returned.'}</span></div><button className="text-button" onClick={() => onNavigate('inspector')}>Details</button></div>}
        {state === 'ready' && history.length > 0 ? <div className="activity-list">{history.slice(0, 4).map((item) => <ActivityRow key={item.id} item={item}/>)}</div> : state === 'unavailable' ? <EmptyState icon={<Clock3 size={20}/>} title="History is not connected yet" text="The backend does not have a history endpoint available. Evaluation results will appear here once it is connected."/> : history.length === 0 && !lastResult ? <EmptyState icon={<ShieldCheck size={20}/>} title="No saved evaluations" text="Run a transaction inspection to start your security activity."/> : null}
      </section>
      <section className="panel posture-panel"><div className="panel-heading"><div><div className="eyebrow">GUARDRAILS</div><h2>Security posture</h2></div><span className="posture-icon"><ShieldCheck size={18}/></span></div><div className="posture-row"><span className="posture-check"><CheckCircle2 size={16}/></span><div><b>Intent is checked first</b><small>Requested and inspected details are compared.</small></div></div><div className="posture-row"><span className="posture-check"><CheckCircle2 size={16}/></span><div><b>Simulation is required</b><small>Unknown or failed simulation cannot be approved.</small></div></div><div className="posture-row"><span className="posture-check"><CheckCircle2 size={16}/></span><div><b>Devnet only</b><small>AgentGuard MVP is restricted to test transactions.</small></div></div><button className="button button-secondary full-button" onClick={() => onNavigate('policies')}>Review policies <ArrowRight size={15}/></button></section>
    </div>
  </div>;
}

function ActivityRow({ item }: { item: HistoryRecord }) {
  return <div className="activity-row"><span className={`decision-mark ${item.decision.toLowerCase()}`}>{item.decision === 'ALLOW' ? <CheckCircle2 size={16}/> : item.decision === 'BLOCK' ? <Ban size={16}/> : <ShieldAlert size={16}/>}</span><div className="activity-main"><b>{item.user_intent?.amountSol ?? '—'} SOL transfer</b><span>To {shortAddress(item.user_intent?.recipient ?? '')} · {item.transaction_inspection?.transactionType || 'Unknown type'}</span></div><time>{formatDate(item.created_at ?? '')}</time><span className={`decision-label ${item.decision.toLowerCase()}`}>{item.decision}</span></div>;
}
function EmptyState({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) { return <div className="empty-state"><span className="empty-icon">{icon}</span><b>{title}</b><p>{text}</p></div>; }
function shortAddress(value: string) { return value.length > 15 ? `${value.slice(0, 6)}…${value.slice(-5)}` : value; }
function formatDate(value: string) { const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Unknown time' : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date); }
function LockKeyholeIcon() { return <ShieldCheck size={14}/>; }
