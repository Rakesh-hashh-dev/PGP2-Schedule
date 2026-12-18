// This module is aliased into the isolated smoke build only.
const user = {
  id: "user_termflow_smoke",
  firstName: "Fixture",
  fullName: "Fixture Student",
  primaryEmailAddress: { emailAddress: "fixture-student@iimsambalpur.ac.in" },
};
const signOut = () => {};
const secondUser = {
  id: "user_termflow_second",
  firstName: "Second",
  fullName: "Second Student",
  primaryEmailAddress: { emailAddress: "second-fixture@iimsambalpur.ac.in" },
};

export function ClerkProvider({ children }) { return children; }
export function useClerk() { return { signOut }; }
export function useUser() {
  const params = new URLSearchParams(location.search);
  const isSignedIn = !params.has("fixtureSignedOut");
  const active = params.has("fixtureSecondAccount") ? secondUser : user;
  return { isSignedIn, isLoaded: true, user: isSignedIn ? active : null };
}
export function useSignIn() { return { isLoaded: true }; }
export function AuthenticateWithRedirectCallback() { return null; }
