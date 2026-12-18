import { useState } from 'react';
import { CalendarDays, Layers, LogOut, ArrowRight } from 'lucide-react';
import Pgp1Workspace from './Pgp1Workspace.jsx';

export default function WorkspaceSelector({ user, signOut, renderSchedule, renderExplore }) {
  const [choice, setChoice] = useState(null);
  const chooseAgain = () => setChoice(null);

  if (choice === 'PGP1') return <Pgp1Workspace user={user} signOut={signOut} accountPreview onExitPreview={chooseAgain} renderExplore={renderExplore} />;
  if (choice === 'PGP2') return renderSchedule(chooseAgain);

  return <main className="bidflow-page bf-workspace-selector" aria-labelledby="workspace-title">
    <div className="bf-workspace-header">
      <div><h1 id="workspace-title">Choose your workspace</h1><p>{user.fullName || user.primaryEmailAddress?.emailAddress}</p></div>
      <button type="button" className="bf-quiet" onClick={signOut}><LogOut size={16} aria-hidden="true" /> Sign out</button>
    </div>
    <div className="bf-workspace-options">
      <button type="button" className="bf-workspace-option" onClick={() => setChoice('PGP1')}>
        <Layers size={30} aria-hidden="true" />
        <strong>Login as PGP1</strong><span>Welcome page, BidFlow and app exploration · Preview</span><ArrowRight size={18} aria-hidden="true" />
      </button>
      <button type="button" className="bf-workspace-option" onClick={() => setChoice('PGP2')}>
        <CalendarDays size={30} aria-hidden="true" />
        <strong>Login as PGP2</strong><span>Your regular TermFlow schedule</span><ArrowRight size={18} aria-hidden="true" />
      </button>
    </div>
  </main>;
}
