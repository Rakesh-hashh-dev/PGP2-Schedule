export const ADMIN_ROLE_CAPABILITIES = Object.freeze({
  monitor: ['admin.read', 'support.read', 'notes.read', 'diagnostics.read'],
  schedule_editor: ['admin.read', 'schedule.publish'],
  communications_editor: ['admin.read', 'communications.publish', 'communications.send', 'diagnostics.read'],
  moderator: ['admin.read', 'moderation.write', 'support.read'],
  superadmin: ['admin.read', 'schedule.publish', 'communications.publish', 'communications.send', 'moderation.write', 'support.read', 'notes.read', 'notes.write', 'diagnostics.read', 'data.read', 'system.publish', 'roles.manage'],
});

export function isKnownAdminRole(role) {
  return typeof role === 'string' && Object.hasOwn(ADMIN_ROLE_CAPABILITIES, role);
}

export function resolveEffectiveRole(roleOrRow, now = new Date()) {
  if (!roleOrRow) return null;
  const role = typeof roleOrRow === 'string' ? roleOrRow : roleOrRow.role;
  if (!isKnownAdminRole(role)) return null;
  const expiresAt = typeof roleOrRow === 'object' ? (roleOrRow.expires_at ?? roleOrRow.expiresAt ?? null) : null;
  if (expiresAt) {
    const expiryTime = new Date(expiresAt).getTime();
    const currentTime = new Date(now).getTime();
    if (Number.isNaN(expiryTime) || expiryTime <= currentTime) {
      return null;
    }
  }
  return role;
}

export function isAdminRoleActive(roleOrRow, now = new Date()) {
  return resolveEffectiveRole(roleOrRow, now) !== null;
}

export function hasAdminCapability(roleOrRow, capability, now = new Date()) {
  const role = typeof roleOrRow === 'object' && roleOrRow !== null
    ? resolveEffectiveRole(roleOrRow, now)
    : roleOrRow;
  return Object.hasOwn(ADMIN_ROLE_CAPABILITIES, role) && ADMIN_ROLE_CAPABILITIES[role].includes(capability);
}

