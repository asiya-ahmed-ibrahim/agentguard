import { AlertTriangle, CheckCircle2, CircleHelp, LockKeyhole, ShieldCheck } from 'lucide-react';
export function PoliciesPage() {
  const policies = [
    { icon: LockKeyhole, tone: 'blue', title: 'Maximum SOL transfer', value: '1 SOL default', detail: 'The backend can override this value with MAX_SOL_PER_TX.', tag: 'CONFIGURABLE' },
    { icon: AlertTriangle, tone: 'amber', title: 'Unsupported transaction types', value: 'Require review', detail: 'Unknown or unsupported transaction types are never automatically approved.', tag: 'REVIEW' },
    { icon: CheckCircle2, tone: 'green', title: 'Simulation before approval', value: 'Required', detail: 'Only an attempted and successful simulation can satisfy the approval rule.', tag: 'REQUIRED' },
    { icon: ShieldCheck, tone: 'red', title: 'Intent mismatch', value: 'Block', detail: 'A definite recipient, asset, amount, or transaction-type mismatch blocks.', tag: 'HARD BLOCK' },
  ];
  return <div className="page-stack"><section className="policy-callout"><span><CircleHelp size={19}/></span><div><b>Read-only policy view</b><p>Policy updates are not exposed by the backend API. These rules describe the current MVP behavior; the backend makes the final decision.</p></div></section><div className="policy-grid">{policies.map(({ icon: Icon, tone, title, value, detail, tag }) => <article className="panel policy-card" key={title}><div className={`policy-icon ${tone}`}><Icon size={19}/></div><div className="eyebrow">{tag}</div><h2>{title}</h2><strong>{value}</strong><p>{detail}</p></article>)}</div><section className="note-panel"><LockKeyhole size={18}/><p><b>Security boundary:</b> the frontend displays policy results but does not enforce wallet signing. A demo agent must refuse to sign unless it receives <code>ALLOW</code> from the backend.</p></section></div>;
}
