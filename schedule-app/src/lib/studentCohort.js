export function studentCohort(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized.endsWith('@iimsambalpur.ac.in')) return null;
  if (normalized.startsWith('mba26')) return 'PGP1';
  if (normalized.startsWith('mba25')) return 'PGP2';
  return null;
}

export function isPgp1Catalog(cohort) {
  return /^PGP1(?:\b|$)/i.test(String(cohort || '').trim());
}

export function canChooseWorkspace(email, verificationStatus) {
  return String(email || '').trim().toLowerCase() === 'mba25rakeshb@iimsambalpur.ac.in' && verificationStatus === 'verified';
}
