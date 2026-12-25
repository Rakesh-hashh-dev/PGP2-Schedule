// Decides what a visitor sees: sign-in, "not an admin", or the workspace.
// This only hides the screens. The database checks the role on every read and write.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ClerkProvider, useClerk, useSignIn, useUser } from '@clerk/clerk-react';
import SsoCallback from '../components/SsoCallback.jsx';
import TermFlowIcon from '../components/TermFlowIcon.jsx';
import { myAdminRole } from '../lib/adminRoles.js';
import { watchAdminRole } from '../lib/adminRoleWatcher.js';
import { setSentryUser } from '../lib/sentry.js';

const AdminShell = lazy(() => import('./AdminShell.jsx'));
const pk = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

export default function AdminSite() {
  return (
    <ClerkProvider publishableKey={pk} afterSignOutUrl="/" clerkJSVariant="headless">
      {window.location.pathname === '/sso-callback' ? <SsoCallback /> : <Gate />}
    </ClerkProvider>
  );
}

function Gate() {
  const { isLoaded, isSignedIn, user } = useUser();
  const { signOut } = useClerk();
  useEffect(() => { if (isLoaded) setSentryUser(user); }, [isLoaded, user]);
  if (!isLoaded) return <Screen busy title="Opening TermFlow Admin" />;
  if (!isSignedIn) return <SignIn />;
  return <RoleGate key={user.id} user={user} onSignOut={signOut} />;
}

function RoleGate({ user, onSignOut }) {
  const [role, setRole] = useState(undefined);
  const [failed, setFailed] = useState(false);
  const watcher = useRef(null);
  useEffect(() => {
    watcher.current = watchAdminRole({
      loadRole: myAdminRole,
      onRole: next => { setFailed(false); setRole(next); },
      onError: () => setFailed(true),
    });
    return () => watcher.current.stop();
  }, []);
  const email = user.primaryEmailAddress?.emailAddress;
  if (role) return <Suspense fallback={<Screen busy title="Opening TermFlow Admin" />}><AdminShell user={user} role={role} onSignOut={onSignOut} /></Suspense>;
  if (role === null) return (
    <Screen title="This account isn't an admin">
      <p>You&apos;re signed in as {email}. Ask a superadmin for access, or use another account.</p>
      <button type="button" className="as-primary" onClick={() => onSignOut()}>Use another account</button>
    </Screen>
  );
  if (failed) return (
    <Screen title="Can't check your access">
      <p>Check your connection. This page keeps trying on its own.</p>
      <button type="button" className="as-primary" onClick={() => watcher.current?.refresh()}>Try again</button>
    </Screen>
  );
  return <Screen busy title="Checking your access" />;
}

function SignIn() {
  const { signIn, isLoaded } = useSignIn();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const start = async () => {
    if (!isLoaded || busy) return;
    setBusy(true); setError('');
    try {
      await signIn.authenticateWithRedirect({
        strategy: 'oauth_google',
        redirectUrl: `${window.location.origin}/sso-callback`,
        redirectUrlComplete: `${window.location.origin}/${window.location.hash}`,
      });
    } catch {
      setError("Google sign-in didn't open. Try again.");
      setBusy(false);
    }
  };
  return (
    <Screen title="TermFlow Admin">
      <p>Sign in with your institute Google account.</p>
      <button type="button" className="as-primary" onClick={start} disabled={!isLoaded || busy}>{busy ? 'Opening Google' : 'Continue with Google'}</button>
      {error && <p className="as-error" role="alert">{error}</p>}
    </Screen>
  );
}

function Screen({ title, busy, children }) {
  return (
    <main className="as-screen" aria-busy={busy || undefined}>
      <div>
        <TermFlowIcon alt="" width="52" height="52" />
        <h1 role={busy ? 'status' : undefined}>{title}</h1>
        {children}
      </div>
    </main>
  );
}
