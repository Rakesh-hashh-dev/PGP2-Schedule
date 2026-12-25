// Rules for the App pages: feature switches, Wrapped and student links.
import { diwaliDecorEnabled } from '../../supabase/functions/_shared/diwali.js';
import { CORE_MODULES, FEATURE_FLAGS, FEATURE_FLAG_KEYS, REGISTRO_FLAGS } from '../components/admin/adminShared.js';

const NOT_SWITCHES = ['maintenanceMode', 'dispatchEnabled'];

export function switchGroups(flags, live) {
  const feature = item => {
    const on = from => (item.key === 'diwaliDecor' ? diwaliDecorEnabled(from) : from.features?.[item.key] !== false);
    return { ...item, id: `features.${item.key}`, feature: true, on: on(flags), was: on(live) };
  };
  const top = item => ({ ...item, id: item.key, on: flags[item.key] !== false, was: live[item.key] !== false });
  const other = Object.keys(flags).filter(key => typeof flags[key] === 'boolean' && !FEATURE_FLAG_KEYS.has(key) && !NOT_SWITCHES.includes(key));
  return [
    { id: 'core', title: 'Main parts of the app', note: 'Off hides it for every student.', items: CORE_MODULES.map(feature) },
    { id: 'social', title: 'Friends and extras', note: 'Smaller features, one by one.', items: FEATURE_FLAGS.map(top) },
    { id: 'registro', title: 'Registro', note: 'Attendance sync and feedback warnings.', items: REGISTRO_FLAGS.map(top) },
    { id: 'other', title: 'Other', note: 'Other on and off settings found in the live configuration.', items: other.map(key => ({ key, id: key, label: key, on: !!flags[key], was: !!live[key] })) },
  ].filter(group => group.items.length);
}

// Turning a switch back restores the exact live value, "never set" included, so it
// stops counting as a change.
export function setSwitch(flags, live, item, on) {
  const next = { ...flags };
  if (!item.feature) {
    if (on !== item.was) next[item.key] = on;
    else if (item.key in live) next[item.key] = live[item.key];
    else delete next[item.key];
    return next;
  }
  const features = { ...flags.features };
  if (on !== item.was) features[item.key] = on;
  else if (live.features && item.key in live.features) features[item.key] = live.features[item.key];
  else delete features[item.key];
  next.features = features;
  if (!Object.keys(features).length && !('features' in live)) delete next.features;
  return next;
}

// The student app opens Wrapped by itself from the last week of Term V, and never
// earlier, so the release day in the settings doesn't change when students get it.
export const WRAPPED_FROM = '2026-12-14';
export const wrappedState = today => (today >= WRAPPED_FROM ? 'live' : 'planned');

export const clampPercent = value => Math.min(100, Math.max(0, Math.round(Number(value) || 0)));
export const experimentKey = name => name.trim().toLowerCase().replace(/\s+/g, '_');

export function moveItem(list, index, step) {
  const to = index + step;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}
export function linkProblem({ title, url, start, end }, safe) {
  if (!title.trim() || !url.trim()) return 'Write a title and an address.';
  if (!safe) return 'The address needs to start with https://, http:// or mailto:.';
  if (!start || !end) return 'Choose the first and last day.';
  return end < start ? 'The last day is before the first day.' : '';
}
