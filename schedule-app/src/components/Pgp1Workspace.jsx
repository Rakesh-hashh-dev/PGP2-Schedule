import { useEffect, useState } from 'react';
import BidFlowPage from './BidFlowPage.jsx';
import TermFlowLoader from './TermFlowLoader.jsx';
import { supabase } from '../lib/supabase.js';
import { isMaintenanceActive } from '../lib/maintenanceGate.js';
import { myAdminRole } from '../lib/adminRoles.js';
import { watchAdminRole } from '../lib/adminRoleWatcher.js';
import Pgp1Welcome from './Pgp1Welcome.jsx';

export default function Pgp1Workspace({ user, signOut, accountPreview = false, onExitPreview, renderExplore, children }) {
  const [access, setAccess] = useState({ loading: true, flags: null, error: false });
  const [adminRole, setAdminRole] = useState(null);
  const [surface, setSurface] = useState('welcome');
  const [bidflowFrom, setBidflowFrom] = useState('welcome');

  useEffect(() => {
    document.body.classList.add('premium-mode');
    if (accountPreview) return;
    const watcher = watchAdminRole({ loadRole: myAdminRole, onRole: setAdminRole });
    return () => watcher.stop();
  }, [accountPreview]);

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const { data, error } = await supabase.from('system_config').select('flags').eq('id', 'global').maybeSingle();
        if (error) throw error;
        if (active) setAccess({ loading: false, flags: data?.flags, error: false });
      } catch {
        if (active) setAccess(previous => ({ ...previous, loading: false, error: true }));
      }
    }
    void refresh();
    const timer = setInterval(refresh, 60_000);
    window.addEventListener('online', refresh);
    return () => { active = false; clearInterval(timer); window.removeEventListener('online', refresh); };
  }, []);

  if (adminRole && !accountPreview) return children;

  if (access.loading) return <main className="loading-screen" role="status"><TermFlowLoader size={72} /><p>Opening TermFlow…</p></main>;
  const restrictedMessage = access.flags?.bannedUsers?.includes(user.id) ? 'Account suspended. Please contact administration.'
    : isMaintenanceActive(access.flags) ? 'TermFlow is currently under maintenance.'
    : access.error && !access.flags ? 'Unable to verify workspace access. Reconnect and reload to continue.' : null;
  if (restrictedMessage) return <main className="loading-screen tf-gate" role="status">
    <p className="tf-gate-msg">{restrictedMessage}</p>
    <div className="tf-gate-actions">
      {accountPreview && <button type="button" className="pgp1-welcome-secondary" onClick={onExitPreview}>Switch workspace</button>}
      <button type="button" className="pgp1-welcome-primary" onClick={signOut}>Sign out</button>
    </div>
  </main>;

  const openBidFlow = () => { setBidflowFrom(surface); setSurface('bidflow'); };
  if (surface === 'bidflow') return <BidFlowPage standalone accountPreview={accountPreview} userId={user.id}
    studentName={user.fullName || user.firstName || user.primaryEmailAddress?.emailAddress}
    onBack={() => setSurface(bidflowFrom)} backLabel={bidflowFrom === 'explore' ? 'Back to app' : 'Back to welcome'}
    onSwitchWorkspace={onExitPreview} onSignOut={signOut} />;
  if (surface === 'explore') return renderExplore({ flags: access.flags, accountPreview, onOpenBidFlow: openBidFlow, onBack: () => setSurface('welcome'), onSwitchWorkspace: onExitPreview });
  return <Pgp1Welcome user={user} accountPreview={accountPreview} onOpenBidFlow={openBidFlow}
    onExplore={() => setSurface('explore')} onSwitchWorkspace={onExitPreview} signOut={signOut} />;
}
