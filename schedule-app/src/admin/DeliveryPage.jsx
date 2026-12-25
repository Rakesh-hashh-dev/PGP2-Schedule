// Whether notifications reached students, one record at a time.
import { AdminNotificationDiagnostics } from '../components/admin/adminParts.jsx';
import { hasAdminCapability } from '../lib/adminCapabilities.js';
import { Panel } from './ui.jsx';
import './messages.css';

export default function DeliveryPage({ admin }) {
  const { allUsers, diagnosticUserId, myRole, pushTokenCount, setDiagnosticUserId, setPushSubscribersModalOpen, setSelectedUser } = admin;
  const inspect = id => { const student = allUsers.find(user => user.user_id === id); if (student) setSelectedUser(student); };
  return <div className="ms-stack">
    <Panel title="Push subscriptions" action={<button type="button" className="as-link" onClick={() => setPushSubscribersModalOpen(true)}>See who</button>}>
      <p className="as-quiet-line pad"><strong className="ms-big">{pushTokenCount ?? 'Not known'}</strong> {pushTokenCount === null ? '' : `for ${allUsers.length} students with a saved profile.`}</p>
    </Panel>
    {hasAdminCapability(myRole, 'diagnostics.read')
      ? <div className="ms-diagnostics"><AdminNotificationDiagnostics workspace="insights" key={diagnosticUserId || 'all'} userId={diagnosticUserId} onClear={() => setDiagnosticUserId(null)} onInspect={inspect} /></div>
      : <p className="as-empty">Your role can&apos;t open the delivery records.</p>}
  </div>;
}
