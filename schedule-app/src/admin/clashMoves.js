// Students the timetable sheet asks to attend one session with the other section.
// The list comes from the private roster; the answers come from each student's profile.
import { applyClassOverrides } from '../lib/overrides.js';
import { clashSuggestions, moveKey, readSessionMoves, sessionNumber } from '../lib/sessionMoves.js';

// `overrides` must be the published changes: a reminder may only mention times students can see.
export function clashRows({ students = [], users = [], classes = [], overrides = {}, term, today }) {
  const byId = new Map(users.map(user => [user.user_id, user]));
  const timetable = applyClassOverrides(classes, overrides);
  return students.flatMap(({ user_id, flags }) => {
    const user = byId.get(user_id);
    if (!user) return [];
    const answers = readSessionMoves(user.courses, term);
    const moved = new Set(answers.moves.map(move => moveKey(move.code, move.session)));
    const kept = new Set(answers.dismissed);
    // Asked again without the answers, so answered requests stay on the list.
    return clashSuggestions(timetable, user.courses, flags, { todayISO: today }).map(item => ({
      id: `${user_id}|${item.key}`, user, code: item.code, session: sessionNumber(item.session), from: item.from, to: item.to,
      name: String(item.flagged.name || item.code).replace(/\s+/g, ' '), flagged: item.flagged, target: item.target,
      with: item.clashesWith.map(c => c.code), status: moved.has(item.key) ? 'moved' : kept.has(item.key) ? 'kept' : 'open',
    }));
  }).sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || (a.flagged.date + a.flagged.start).localeCompare(b.flagged.date + b.flagged.start));
}

export function clashTotals(rows) {
  const people = status => new Set(rows.filter(row => !status || row.status === status).map(row => row.user.user_id)).size;
  return { asked: people(), open: people('open') };
}
