import { ArrowRight, Check, CircleHelp, FileCheck2, ShieldAlert, X } from 'lucide-react';
import type { EvaluateRequest, EvaluateResponse } from '../../../shared/contracts';

interface Props { request: EvaluateRequest | null; result: EvaluateResponse | null; onInspect: () => void; }
export function IntentPage({ request, result, onInspect }: Props) {
  if (!request || !result) return <div className="panel page-empty"><span className="empty-icon"><FileCheck2 size={22}/></span><h2>No inspection to compare</h2><p>Run a transaction inspection first. The requested details and the actual inspected details will appear here.</p><button className="button button-primary" onClick={onInspect}>Open transaction inspector <ArrowRight size={16}/></button></div>;
  const i = result.inspection;
  const rows = [
    { label: 'Action / type', requested: request.userIntent.action, actual: i.transactionType || 'Not available', match: i.transactionType === 'SOL_TRANSFER' },
    { label: 'Asset', requested: request.userIntent.asset, actual: i.asset || 'Not available', match: i.asset === request.userIntent.asset },
    { label: 'Amount', requested: `${request.userIntent.amountSol} SOL`, actual: i.amountSol == null ? 'Not available' : `${i.amountSol} ${i.asset ?? 'SOL'}`, match: i.amountSol === request.userIntent.amountSol },
    { label: 'Recipient', requested: request.userIntent.recipient, actual: i.recipient || 'Not available', match: i.recipient === request.userIntent.recipient },
  ];
  return <div className="page-stack"><section className="panel intent-summary"><div className="intent-summary-icon"><FileCheck2 size={20}/></div><div><div className="eyebrow">VERIFICATION SUMMARY</div><h2>Intent {result.intentStatus.toLowerCase()}</h2><p>Comparison is based on the latest backend inspection result.</p></div><span className={`decision-label ${result.decision.toLowerCase()}`}>{result.decision}</span></section>
    <section className="panel comparison-panel"><div className="panel-heading"><div><div className="eyebrow">FIELD-BY-FIELD COMPARISON</div><h2>Requested vs. inspected</h2></div></div><div className="comparison-head"><span>DETAIL</span><span>USER REQUESTED</span><span>TRANSACTION INSPECTED</span><span>STATUS</span></div>{rows.map((row) => {const known = row.actual !== 'Not available'; return <div className="comparison-row" key={row.label}><b>{row.label}</b><span className="comparison-value">{row.requested}</span><span className="comparison-value">{row.actual}</span><span className={`comparison-status ${known ? row.match ? 'match' : 'mismatch' : 'unclear'}`}>{known ? row.match ? <><Check size={14}/> Match</> : <><X size={14}/> Mismatch</> : <><CircleHelp size={14}/> Unknown</>}</span></div>;})}</section>
    <section className="note-panel"><ShieldAlert size={18}/><p><b>Decision rule:</b> a definite mismatch blocks the transaction. Missing or unclear inspection data requires review. A matching intent alone does not approve a transaction; policy checks and successful simulation are also required.</p></section>
  </div>;
}
