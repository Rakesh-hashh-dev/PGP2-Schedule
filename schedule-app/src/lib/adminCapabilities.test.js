import { expect, it } from 'vitest';
import { hasAdminCapability, isKnownAdminRole, resolveEffectiveRole } from './adminCapabilities.js';

it('fails closed for unknown, inherited, null and missing roles', () => {
  for (const role of [null, undefined, '', 'owner', '__proto__', 'toString']) {
    expect(isKnownAdminRole(role)).toBe(false);
    expect(hasAdminCapability(role, 'system.publish')).toBe(false);
  }
});

it('gives scoped editors only their explicit write capabilities', () => {
  expect(hasAdminCapability('schedule_editor', 'schedule.publish')).toBe(true);
  expect(hasAdminCapability('schedule_editor', 'communications.send')).toBe(false);
  expect(hasAdminCapability('communications_editor', 'communications.send')).toBe(true);
  for (const role of ['monitor','schedule_editor','communications_editor','moderator']) {
    expect(hasAdminCapability(role, 'system.publish')).toBe(false);
    expect(hasAdminCapability(role, 'roles.manage')).toBe(false);
  }
  expect(hasAdminCapability('superadmin', 'roles.manage')).toBe(true);
  expect(hasAdminCapability('superadmin', 'unknown.capability')).toBe(false);
});

it('enforces role expiry in resolveEffectiveRole and hasAdminCapability', () => {
  const future = new Date(Date.now() + 86400000).toISOString();
  const past = new Date(Date.now() - 86400000).toISOString();

  // Active future role
  expect(resolveEffectiveRole({ role: 'superadmin', expires_at: future })).toBe('superadmin');
  expect(hasAdminCapability({ role: 'superadmin', expires_at: future }, 'roles.manage')).toBe(true);

  // Expired past role
  expect(resolveEffectiveRole({ role: 'superadmin', expires_at: past })).toBe(null);
  expect(hasAdminCapability({ role: 'superadmin', expires_at: past }, 'roles.manage')).toBe(false);

  // No expiry
  expect(resolveEffectiveRole({ role: 'moderator', expires_at: null })).toBe('moderator');
  expect(hasAdminCapability({ role: 'moderator', expires_at: null }, 'moderation.write')).toBe(true);

  // Bare string role
  expect(resolveEffectiveRole('schedule_editor')).toBe('schedule_editor');
});

