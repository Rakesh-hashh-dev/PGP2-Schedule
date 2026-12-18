import { describe, expect, it } from 'vitest';
import { studentCohort, isPgp1Catalog, canChooseWorkspace } from './studentCohort.js';

describe('student cohort', () => {
  it('classifies institutional intake prefixes without trusting external domains', () => {
    expect(studentCohort('MBA26first@IIMSAMBALPUR.AC.IN')).toBe('PGP1');
    expect(studentCohort('mba25second@iimsambalpur.ac.in')).toBe('PGP2');
    expect(studentCohort('mba26first@example.com')).toBeNull();
    expect(studentCohort('staff@iimsambalpur.ac.in')).toBeNull();
  });
  it('accepts PGP1 labels and rejects unrelated catalog cohorts', () => {
    expect(isPgp1Catalog('PGP1')).toBe(true);
    expect(isPgp1Catalog('PGP1 2026–28')).toBe(true);
    expect(isPgp1Catalog('PGP2')).toBe(false);
  });
  it('allows the chooser only for the verified designated account', () => {
    expect(canChooseWorkspace('MBA25RAKESHB@iimsambalpur.ac.in', 'verified')).toBe(true);
    expect(canChooseWorkspace('mba25rakeshb@iimsambalpur.ac.in', 'unverified')).toBe(false);
    expect(canChooseWorkspace('mba25other@iimsambalpur.ac.in', 'verified')).toBe(false);
    expect(canChooseWorkspace('mba26other@iimsambalpur.ac.in', 'verified')).toBe(false);
  });
});
