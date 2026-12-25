import { describe, expect, it } from 'vitest';
import { accountBatch, countAccounts, countAllAccounts } from '../../supabase/functions/_shared/accountCounts.js';
import { studentCohort } from './studentCohort.js';
import { userCountCard } from './accountCount.js';

const account = (id, email) => ({ id, primary_email_address_id: `e${id}`, email_addresses: [{ id: 'old', email_address: 'mba25old@iimsambalpur.ac.in' }, { id: `e${id}`, email_address: email }] });

describe('counting accounts', () => {
  it('uses the same batches as the app', () => {
    for (const email of ['mba25a@iimsambalpur.ac.in', ' MBA26b@IIMSambalpur.ac.in ', 'mba26x@example.com', 'staff@iimsambalpur.ac.in', 'mba24a@iimsambalpur.ac.in', '', null]) {
      expect(accountBatch(email)).toBe(studentCohort(email)?.toLowerCase() ?? 'other');
    }
  });

  it('goes by the primary email and counts each account once', () => {
    const rows = [account(1, 'mba25a@iimsambalpur.ac.in'), account(2, 'mba26b@iimsambalpur.ac.in'), account(2, 'mba26b@iimsambalpur.ac.in'), account(3, 'me@gmail.com'), { id: 4 }];
    expect(countAccounts(rows)).toEqual({ total: 4, pgp2: 1, pgp1: 1, other: 2 });
  });

  it('reads every page, and fails rather than returning part of the total', async () => {
    const all = Array.from({ length: 7 }, (_, i) => account(i + 1, 'mba25a@iimsambalpur.ac.in'));
    const page = async (limit, offset) => all.slice(offset, offset + limit);
    expect((await countAllAccounts(page, 3)).total).toBe(7);
    expect((await countAllAccounts(page, 7)).total).toBe(7);
    await expect(countAllAccounts(page, 1, 3)).rejects.toThrow('Too many');
    await expect(countAllAccounts(async () => ({ errors: [] }))).rejects.toThrow('Unexpected');
  });
});

describe('the Total users card', () => {
  it('shows all accounts with the split', () => {
    expect(userCountCard({ total: 252, pgp2: 210, pgp1: 32, other: 10 }, 212)).toEqual({ value: 252, note: '210 PGP2 · 32 PGP1 · 10 other' });
    expect(userCountCard({ total: 3, pgp2: 3, pgp1: 0, other: 0 }, 2).note).toBe('3 PGP2');
  });

  it('says so when only saved profiles are known', () => {
    expect(userCountCard(null, 212)).toEqual({ value: 212, note: expect.stringMatching(/Saved profiles only/) });
    expect(userCountCard(null, null).value).toBe('—');
  });
});
