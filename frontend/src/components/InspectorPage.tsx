import { useState, type FormEvent } from 'react';
import { AlertCircle, ArrowDown, ArrowRightLeft, Check, CircleHelp, LoaderCircle, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import type { EvaluateRequest, EvaluateResponse } from '../../../shared/contracts';
import { evaluateTransaction } from '../services/api';

interface Props { onResult: (request: EvaluateRequest, result: EvaluateResponse) => void; }

export function InspectorPage({ onResult }: Props) {
  const [amount, setAmount] = useState('0.1');
  const [recipient, setRecipient] = useState('');
  const [transactionBase64, setTransactionBase64] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<EvaluateResponse | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setResult(null);
    const amountSol = Number(amount);
    if (!Number.isFinite(amountSol) || amountSol <= 0) { setError('Enter an amount greater than zero.'); return; }
    if (!recipient.trim()) { setError('Enter the recipient address you expect.'); return; }
    if (!transactionBase64.trim()) { setError('Paste the serialized transaction in Base64.'); return; }
    const body: EvaluateRequest = { userIntent: { action: 'TRANSFER', asset: 'SOL', amountSol, recipient: recipient.trim() }, transactionBase64: transactionBase64.trim() };
    setLoading(true);
    try { const response = await evaluateTransaction(body); setResult(response); onResult(body, response); }
    catch (e) { setError(e instanceof Error ? e.message : 'Evaluation failed. Check the backend and try again.'); }
    finally { setLoading(false); }
  }

  return <div className="inspector-layout">
    <section className="panel form-panel"><div className="panel-heading"><div><div className="eyebrow">PROPOSED ACTION</div><h2>Describe the expected transfer</h2></div><span className="step-chip">STEP 01</span></div><p className="panel-intro">Tell AgentGuard what the user asked for, then provide the unsigned transaction for inspection.</p>
      <form onSubmit={submit} className="inspector-form">
        <div className="form-row two-columns"><label>Action<select value="TRANSFER" disabled><option>TRANSFER</option></select></label><label>Asset<select value="SOL" disabled><option>SOL · Native</option></select></label></div>
        <label>Requested amount <span className="label-hint">SOL</span><div className="input-with-suffix"><input type="number" min="0.000000001" step="0.000000001" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.1" required/><span>SOL</span></div></label>
        <label>Expected recipient <span className="label-hint">Solana address</span><input value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="Enter the destination wallet address" autoComplete="off" required/></label>
        <label>Serialized transaction <span className="label-hint">Base64</span><textarea value={transactionBase64} onChange={(e) => setTransactionBase64(e.target.value)} placeholder="Paste unsigned serialized transaction data…" rows={5} spellCheck={false} required/><span className="field-help"><CircleHelp size={13}/> Never paste private keys or seed phrases.</span></label>
        {error && <div className="inline-error" role="alert"><AlertCircle size={17}/><span>{error}</span></div>}
        <button className="button button-primary submit-button" type="submit" disabled={loading}>{loading ? <><LoaderCircle className="spin" size={17}/> Inspecting transaction…</> : <><ShieldCheck size={17}/> Evaluate transaction</>}</button>
        <p className="form-footnote"><span className="live-dot"/> Devnet inspection · No signing or transaction sending</p>
      </form>
    </section>
    <section className="panel result-panel"><div className="panel-heading"><div><div className="eyebrow">DETERMINISTIC DECISION</div><h2>Evaluation result</h2></div>{result && <span className="timestamp">{formatDate(result.evaluatedAt)}</span>}</div>
      {result ? <EvaluationResult result={result}/> : <div className="result-empty"><div className="result-empty-icon"><ArrowRightLeft size={24}/></div><b>Waiting for a transaction</b><p>Submit the request to see the backend’s inspection, simulation, and decision.</p><div className="result-flow"><span>User intent</span><ArrowDown size={14}/><span>Inspection + policy</span><ArrowDown size={14}/><span>Decision</span></div></div>}
    </section>
  </div>;
}

function EvaluationResult({ result }: { result: EvaluateResponse }) {
  const decision = result.decision.toLowerCase(); const inspection = result.inspection;
  return <div className="evaluation-result"><div className={`decision-banner ${decision}`}><span className="decision-symbol">{decision === 'allow' ? <Check size={23}/> : decision === 'block' ? <X size={23}/> : <ShieldAlert size={23}/>}</span><div><span>AGENTGUARD DECISION</span><strong>{result.decision}</strong></div><span className="decision-flag">{result.requiresHumanReview ? 'HUMAN REVIEW' : result.decision === 'ALLOW' ? 'CHECKS PASSED' : 'DO NOT SIGN'}</span></div>
    <div className="match-line"><span className={`match-icon ${result.intentMatch ? 'good' : result.intentStatus === 'MISMATCH' ? 'bad' : 'unknown'}`}>{result.intentMatch ? <Check size={15}/> : result.intentStatus === 'MISMATCH' ? <X size={15}/> : <CircleHelp size={15}/>}</span><b>Intent {result.intentStatus.toLowerCase()}</b><span>{result.intentMatch ? 'Requested details match the inspection.' : 'See the reasons below.'}</span></div>
    <div className="detail-grid"><Detail label="Transaction type" value={inspection.transactionType || 'Unknown'}/><Detail label="Sender" value={inspection.sender || 'Not available'} mono/><Detail label="Recipient" value={inspection.recipient || 'Not available'} mono/><Detail label="Detected amount" value={inspection.amountSol == null ? 'Not available' : `${inspection.amountSol} ${inspection.asset ?? 'SOL'}`}/></div>
    <div className="simulation-row"><div className={`simulation-icon ${inspection.simulation?.success === true ? 'good' : inspection.simulation?.success === false ? 'bad' : 'unknown'}`}>{inspection.simulation?.success === true ? <Check size={15}/> : inspection.simulation?.success === false ? <X size={15}/> : <CircleHelp size={15}/>}</div><div><b>Simulation {inspection.simulation?.attempted ? inspection.simulation.success === true ? 'succeeded' : inspection.simulation.success === false ? 'failed' : 'status unknown' : 'not attempted'}</b><span>{inspection.simulation?.error || (inspection.simulation?.attempted ? 'Reported by the Solana inspection module.' : 'A simulation is required before automatic approval.')}</span></div></div>
    {(result.reasons.length > 0 || inspection.warnings.length > 0) && <div className="reasons-block"><div className="eyebrow">REASONS & WARNINGS</div>{[...result.reasons, ...inspection.warnings].map((reason, index) => <div className="reason-row" key={`${index}-${reason}`}><AlertCircle size={14}/><span>{reason}</span></div>)}</div>}
  </div>;
}
function Detail({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) { return <div className="detail-cell"><span>{label}</span><b className={mono ? 'mono' : ''} title={value}>{value}</b></div>; }
function formatDate(value: string) { const date = new Date(value); return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date); }
