// Shown to an admin while the app runs at a chosen moment. See lib/timeMachine.js.
import { Clock, X } from 'lucide-react';
import '../styles/view-as.css';

export default function TimeMachineBar({ at, onLeave }) {
  const shown = new Date(at).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  return (
    <aside className="view-as-bar" aria-label="Time Machine">
      <Clock size={16} aria-hidden="true" />
      <p role="status"><b>Showing {shown}</b><span>Only this tab. Anything you save here is real.</span></p>
      <button type="button" onClick={onLeave} aria-label="Back to the real time"><X size={16} aria-hidden="true" /></button>
    </aside>
  );
}
