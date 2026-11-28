import { useEffect, useState } from 'react';
import { Activity, AlertCircle, ArrowRight, LoaderCircle, RefreshCw } from 'lucide-react';
import { getHistory, type HistoryRecord } from '../services/api';

export function ActivityPage() {
  const [items, setItems] = useState<HistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  async function load() { setLoading(true); setError(''); try { setItems(await getHistory()); } catch (e) { setError(e instanceof Error ? e.message : 'Could not load evaluation history.'); } finally { setLoading(false); } }
  useEffect(() => { void load(); }, []);
  return <section className="panel activity-page-panel"><div className="panel-heading"><div><div className="eyebrow">BACKEND-SAVED RECORDS</div><h2>Evaluation history</h2></div><button className="button button-secondary" onClick={() => void load()} disabled={loading}><RefreshCw size={15} className={loading ? 'spin' : ''}/> Refresh</button></div>
    {loading ? <div className="empty-state"><LoaderCircle className="spin" size={22}/><b>Loading history</b><p>Requesting saved evaluations from the backend.</p></div> : error ? <div className="empty-state error-state"><span className="empty-icon"><AlertCircle size={20}/></span><b>History is unavailable</b><p>{error}</p><small>The backend history route may not be connected yet.</small><button className="button button-secondary" onClick={() => void load()}><RefreshCw size={15}/> Try again</button></div> : items.length === 0 ? <div className="empty-state"><span className="empty-icon"><Activity size={20}/></span><b>No saved evaluations</b><p>Once the backend saves evaluation results, they will appear here.</p></div> : <div className="table-wrap"><table className="history-table"><thead><tr><th>DECISION</th><th>REQUESTED TRANSFER</th><th>INSPECTED TYPE</th><th>INTENT</th><th>TIME</th><th></th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td><span className={`decision-label ${item.decision.toLowerCase()}`}>{item.decision}</span></td><td><b>{item.user_intent?.amountSol ?? '—'} SOL</b><small>To {shortAddress(item.user_intent?.recipient ?? '')}</small></td><td>{item.transaction_inspection?.transactionType || 'Unknown'}</td><td>{item.intent_status ?? 'UNKNOWN'}</td><td>{formatDate(item.created_at ?? '')}</td><td><button className="table-more" title={(item.reasons ?? []).join('; ')} aria-label="View reasons"><ArrowRight size={15}/></button></td></tr>)}</tbody></table></div>}
  </section>;
}
function shortAddress(value: string) { return value.length > 16 ? `${value.slice(0, 7)}…${value.slice(-5)}` : value; }
function formatDate(value: string) { const d = new Date(value); return Number.isNaN(d.getTime()) ? 'Unknown' : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d); }
