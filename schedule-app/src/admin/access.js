// Rules for admin roles: what each one can do, and who can't be removed.
import { ADMIN_ROLE_CAPABILITIES } from '../lib/adminCapabilities.js';
import { addDays } from './timetable.js';
import { istTime } from './messages.js';

export const ROLES = [
  { id: 'superadmin', name: 'Superadmin', tone: 'violet', text: 'Everything, including who else is an admin.' },
  { id: 'schedule_editor', name: 'Schedule editor', tone: 'blue', text: 'Changes the timetable and BidFlow. Nothing else.' },
  { id: 'communications_editor', name: 'Communications editor', tone: 'good', text: 'Sends pushes and publishes banners, notes and links.' },
  { id: 'moderator', name: 'Moderator', tone: 'warn', text: 'Handles reports and reads student feedback.' },
  { id: 'monitor', name: 'Monitor', tone: '', text: "Can look around, but can't change anything." },
];
export const roleOf = id => ROLES.find(role => role.id === id) || { id, name: String(id || 'Unknown').replaceAll('_', ' '), tone: '', text: '' };

const AREAS = [
  ['Timetable and BidFlow', 'schedule.publish'], ['Messages and pushes', 'communications.publish'], ['Reports from students', 'moderation.write'],
  ['Student feedback', null, 'support.read'], ['Private notes', 'notes.write', 'notes.read'], ['App settings', 'system.publish'], ['Admin roles', 'roles.manage'],
];
// "change", "view" or "" for each area, read from the same list the checks use.
export const roleAreas = role => AREAS.map(([name, write, read]) => {
  const can = ADMIN_ROLE_CAPABILITIES[role] || [];
  return { name, can: write && can.includes(write) ? 'change' : read && can.includes(read) ? 'view' : '' };
});

export function accessState(expiresAt, now) {
  if (!expiresAt) return { state: 'open' };
  const left = Date.parse(expiresAt) - now;
  return { state: left <= 0 ? 'ended' : left < 3 * 86400_000 ? 'soon' : 'until', at: expiresAt };
}
// The database refuses to leave no permanent superadmin. Saying so first is kinder.
export const lastSuperadmin = (roster, id) => {
  const permanent = roster.filter(row => row.role === 'superadmin' && !row.expires_at);
  return permanent.length === 1 && permanent[0].user_id === id;
};
export function endPresets(now, termEnd) {
  const today = istTime(now).slice(0, 10);
  return [['1 day', addDays(today, 1)], ['1 week', addDays(today, 7)], ['1 month', addDays(today, 30)], ...(termEnd > today ? [['Term end', termEnd]] : [])]
    .map(([label, day]) => ({ label, at: `${day}T23:59` }));
}
export function findPeople(users, text, limit = 6) {
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hay = user => `${user.name || ''} ${user.email || ''} ${user.user_id}`.toLowerCase();
  return users.filter(user => words.every(word => hay(user).includes(word))).slice(0, limit);
}
// The newest sign-in of each admin.
export function lastSignIns(log) {
  const latest = new Map();
  for (const entry of log) { const id = entry.admin_id || entry.user_id; if (!latest.has(id) || latest.get(id) < entry.created_at) latest.set(id, entry.created_at); }
  return latest;
}
export function deviceName(agent) {
  const text = String(agent || '');
  if (!text) return '';
  const browser = /Edg\//.test(text) ? 'Edge' : /OPR\//.test(text) ? 'Opera' : /SamsungBrowser/.test(text) ? 'Samsung Internet' : /Chrome\/|CriOS/.test(text) ? 'Chrome' : /Firefox|FxiOS/.test(text) ? 'Firefox' : /Safari/.test(text) ? 'Safari' : 'Browser';
  const system = /iPhone|iPad/.test(text) ? 'iPhone or iPad' : /Android/.test(text) ? 'Android' : /Windows/.test(text) ? 'Windows' : /Mac OS/.test(text) ? 'Mac' : /Linux/.test(text) ? 'Linux' : '';
  return system ? `${browser} on ${system}` : browser;
}
