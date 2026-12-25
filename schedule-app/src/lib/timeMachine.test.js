import { expect, it } from 'vitest';
import { asOfFromHash } from './timeMachine.js';

it('reads the moment from the hash and ignores anything else', () => {
  expect(asOfFromHash('#asOf=2026-12-28T09:00')).toBe('2026-12-28T09:00');
  expect(asOfFromHash('#asOf=2026-12-28T09%3A00')).toBe('2026-12-28T09:00');
  for (const hash of ['', '#', '#asOf=', '#asOf=tomorrow', '#asOf=2026-13-28T09:00', '#asOf=2026-12-28', '#viewAs=user_1']) expect(asOfFromHash(hash), hash).toBe(null);
});
