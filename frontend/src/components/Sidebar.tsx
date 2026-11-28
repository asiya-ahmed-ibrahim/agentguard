import {
  Activity,
  ArrowLeftRight,
  Blocks,
  CircleHelp,
  FileCheck2,
  LayoutDashboard,
  LockKeyhole,
  Settings,
  ShieldCheck,
} from 'lucide-react';

export type PageKey = 'overview' | 'inspector' | 'intent' | 'policies' | 'activity' | 'settings';

const items: { id: PageKey; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'inspector', label: 'Transaction Inspector', icon: ArrowLeftRight },
  { id: 'intent', label: 'Intent Verification', icon: FileCheck2 },
  { id: 'policies', label: 'Policies', icon: LockKeyhole },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface SidebarProps {
  activePage: PageKey;
  onNavigate: (page: PageKey) => void;
}

export function Sidebar({ activePage, onNavigate }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand-lockup">
        <div className="brand-mark"><ShieldCheck size={22} strokeWidth={2.2} /></div>
        <div><strong>AgentGuard</strong><span>TRANSACTION SECURITY</span></div>
      </div>
      <div className="workspace-label">WORKSPACE <span className="live-dot" /></div>
      <nav className="main-nav" aria-label="Main navigation">
        {items.map(({ id, label, icon: Icon }) => (
          <button key={id} className={`nav-item ${activePage === id ? 'active' : ''}`} onClick={() => onNavigate(id)}>
            <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <div className="network-card"><Blocks size={16} /><div><b>Solana Devnet</b><span>Test environment</span></div><span className="network-pip" /></div>
        <button className="help-link" onClick={() => onNavigate('settings')}><CircleHelp size={17} /> Help & configuration</button>
        <div className="sidebar-footer"><span className="footer-shield"><ShieldCheck size={15} /></span><span>Security decisions are deterministic.</span></div>
      </div>
    </aside>
  );
}
