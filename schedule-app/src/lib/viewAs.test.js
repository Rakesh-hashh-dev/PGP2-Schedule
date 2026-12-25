import { describe, expect, it, vi } from 'vitest';
import { guardFetch, guardStorage, readsOnly, viewAsFromHash } from './viewAs.js';

const DB = 'https://db.example.co';

describe('view as student', () => {
  it('reads the student id from the hash and ignores anything odd', () => {
    expect(viewAsFromHash('#viewAs=user_2abC-9')).toBe('user_2abC-9');
    expect(viewAsFromHash('#viewAs=%3Cscript%3E')).toBe(null);
    expect(viewAsFromHash('#other=1')).toBe(null);
    expect(viewAsFromHash('')).toBe(null);
  });

  it('allows reading and refuses everything that could change data', () => {
    expect(readsOnly(`${DB}/rest/v1/profiles?select=courses`, 'GET', DB)).toBe(true);
    expect(readsOnly(`${DB}/rest/v1/profiles`, 'HEAD', DB)).toBe(true);
    expect(readsOnly(`${DB}/rest/v1/rpc/get_friend_pets`, 'POST', DB)).toBe(true);
    expect(readsOnly(`${DB}/rest/v1/rpc/admin_role`, 'POST', DB)).toBe(true);
    for (const method of ['POST', 'PATCH', 'PUT', 'DELETE', 'patch']) expect(readsOnly(`${DB}/rest/v1/profiles`, method, DB)).toBe(false);
    for (const call of ['record_presence_heartbeat', 'pet_state_merge', 'submit_feedback', 'admin_set_role', 'get_friend_pets/x']) {
      expect(readsOnly(`${DB}/rest/v1/rpc/${call}`, 'POST', DB)).toBe(false);
    }
    expect(readsOnly(`${DB}/functions/v1/send-push`, 'POST', DB)).toBe(false);
    expect(readsOnly(`${DB}/storage/v1/object/board/x.webp`, 'POST', DB)).toBe(false);
    expect(readsOnly('https://clerk.example.com/v1/client/sessions/x/tokens', 'POST', DB)).toBe(true);
  });

  it('answers a refused request without sending it', async () => {
    const send = vi.fn(() => Promise.resolve('sent')); const refused = vi.fn();
    const guarded = guardFetch(send, DB, refused);
    expect(await guarded(`${DB}/rest/v1/profiles`)).toBe('sent');
    const reply = await guarded(new Request(`${DB}/rest/v1/profiles`, { method: 'POST', body: '{}' }));
    expect(reply.status).toBe(403);
    expect((await reply.json()).code).toBe('VIEW_ONLY');
    expect((await guarded(new URL(`${DB}/rest/v1/attendance`), { method: 'DELETE' })).status).toBe(403);
    expect(send).toHaveBeenCalledTimes(1);
    expect(refused).toHaveBeenCalledTimes(2);
  });

  it('keeps browser storage untouched, and hides what the admin has there', () => {
    class Store {
      constructor(data) { this.data = { ...data }; }
      getItem(key) { return key in this.data ? this.data[key] : null; }
      setItem(key, value) { this.data[key] = String(value); }
      removeItem(key) { delete this.data[key]; }
      clear() { this.data = {}; }
    }
    const before = { 'pgp2.setup': 'mine', 'pgp2.theme': 'dark', 'pgp2-feed-cache': 'feed', __clerk_x: 'a' };
    const local = new Store(before); const session = new Store({});
    guardStorage(local, Store.prototype);
    expect(local.getItem('pgp2.setup')).toBe(null);
    expect(local.getItem('pgp2.theme')).toBe('dark');
    expect(local.getItem('pgp2-feed-cache')).toBe('feed');
    local.setItem('pgp2.setup', 'theirs'); local.setItem('pgp2.theme', 'light');
    expect(local.getItem('pgp2.setup')).toBe('theirs');
    expect(local.getItem('pgp2.theme')).toBe('light');
    local.removeItem('pgp2.theme');
    expect(local.getItem('pgp2.theme')).toBe(null);
    local.clear();
    expect(local.data).toEqual(before);
    local.setItem('__clerk_x', 'b');
    expect(local.data.__clerk_x).toBe('b');
    session.setItem('a', '1');
    expect(session.data).toEqual({ a: '1' });
  });
});
