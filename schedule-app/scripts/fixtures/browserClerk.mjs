// This module is aliased into the isolated smoke build only.
const user = {
  id: "user_termflow_smoke",
  firstName: "Fixture",
  fullName: "Fixture Student",
  primaryEmailAddress: { emailAddress: "mba25fixture@iimsambalpur.ac.in", verification: { status: "verified" } },
};
const signOut = () => {};
const secondUser = {
  id: "user_termflow_second",
  firstName: "Second",
  fullName: "Second Student",
  primaryEmailAddress: { emailAddress: "second-fixture@iimsambalpur.ac.in" },
};
const pgp1User = {
  id: "user_termflow_pgp1",
  firstName: "First Year",
  fullName: "First Year Student",
  primaryEmailAddress: { emailAddress: "mba26fixture@iimsambalpur.ac.in", verification: { status: "verified" } },
};
const ownerUser = {
  ...user,
  primaryEmailAddress: { emailAddress: "mba25rakeshb@iimsambalpur.ac.in", verification: { status: "verified" } },
};

export function ClerkProvider({ children }) { return children; }
export function useClerk() { return { signOut }; }
export function useUser() {
  const params = new URLSearchParams(location.search);
  const isSignedIn = !params.has("fixtureSignedOut");
  const active = params.has("fixtureOwner") ? ownerUser : params.has("fixturePgp1") ? pgp1User : params.has("fixtureSecondAccount") ? secondUser : user;
  return { isSignedIn, isLoaded: true, user: isSignedIn ? active : null };
}
export function useSignIn() { return { isLoaded: true }; }
export function AuthenticateWithRedirectCallback() { return null; }
