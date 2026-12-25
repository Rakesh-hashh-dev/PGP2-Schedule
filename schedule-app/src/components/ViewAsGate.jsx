// Shows the app as one student sees it, for admins. See lib/viewAs.js for how the tab
// is kept from saving anything.
import { useEffect, useMemo, useState } from 'react';
import { Eye, X } from 'lucide-react';
import TermFlowLoader from './TermFlowLoader.jsx';
import { supabase } from '../lib/supabase.js';
import { myAdminRole } from '../lib/adminRoles.js';
import { stopViewingAs, VIEW_AS_REFUSED } from '../lib/viewAs.js';
import '../styles/view-as.css';

function leave() {
  stopViewingAs();
  window.close(); // the admin site opened this tab; if the browser won't close it, reload as yourself
  setTimeout(() => window.location.replace('/'), 200);
}

async function loadStudent(id, ownerEmail) {
  if (!ownerEmail && !await myAdminRole()) return { problem: 'Only admins can view the app as a student.' };
  const { data, error } = await supabase.from('profiles').select('courses, email').eq('user_id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return { problem: "This student's profile wasn't found." };
  return { student: { user_id: id, name: String(data.courses?._name || '').trim() || 'Student', imageUrl: data.courses?._imageUrl || '', email: data.email || '' } };
}

export default function ViewAsGate({ id, ownerEmail, children }) {
  const [state, setState] = useState({});
  const [attempt, setAttempt] = useState(0);
  const [refused, setRefused] = useState(false);

  useEffect(() => {
    let alive = true;
    loadStudent(id, ownerEmail)
      .then(next => { if (alive) setState(next); })
      .catch(() => { if (alive) setState({ problem: "Couldn't load this student. Check your connection and try again.", retry: true }); });
    return () => { alive = false; };
  }, [id, ownerEmail, attempt]);

  useEffect(() => {
    let timer;
    const show = () => { setRefused(true); clearTimeout(timer); timer = setTimeout(() => setRefused(false), 4000); };
    window.addEventListener(VIEW_AS_REFUSED, show);
    return () => { clearTimeout(timer); window.removeEventListener(VIEW_AS_REFUSED, show); };
  }, []);

  // The student in place of the admin's sign-in. A plain object on purpose: it has none of
  // Clerk's methods, so the app can't change the admin's own account from here.
  const { student } = state;
  const shown = useMemo(() => student && {
    id: student.user_id, firstName: student.name.split(/\s+/)[0], fullName: student.name, username: student.name,
    imageUrl: student.imageUrl, hasImage: !!student.imageUrl,
    primaryEmailAddress: { emailAddress: student.email, verification: { status: 'verified' } },
  }, [student]);

  if (state.problem) return (
    <main className="loading-screen">
      <p className="loading-label" role="alert">{state.problem}</p>
      <div className="view-as-actions">
        {state.retry && <button type="button" onClick={() => { setState({}); setAttempt(n => n + 1); }}>Try again</button>}
        <button type="button" onClick={leave}>Go to my own app</button>
      </div>
    </main>
  );
  if (!student) return <main className="loading-screen" role="status"><TermFlowLoader variant="splash" size={72} /><p className="loading-label">Opening the student's app…</p></main>;

  return <>
    {children({ student, user: shown, signOut: leave })}
    <aside className={`view-as-bar${refused ? ' is-refused' : ''}`} aria-label="Viewing as a student">
      <Eye size={16} aria-hidden="true" />
      <p role="status">
        <b>{refused ? "Not saved, you're only viewing" : `Viewing as ${student.name}`}</b>
        <span>This is their timetable. Attendance and alerts stay private.</span>
      </p>
      <button type="button" onClick={leave} aria-label="Stop viewing as this student"><X size={16} aria-hidden="true" /></button>
    </aside>
  </>;
}
